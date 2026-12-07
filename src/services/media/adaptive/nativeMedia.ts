import { File } from 'expo-file-system';
import { toByteArray } from 'base64-js';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { adaptivePolicyVersion, limits, profiles, videoPolicy, type ImageProfile } from './bloomMediaPolicy.cjs';
import { privateImage } from './imageMetadata.cjs';
import { analyzeImage, imageQuality } from './imageQuality.cjs';
import { queueMediaWork } from './mediaWorkQueue.cjs';
import { mediaQueueSignal } from './mediaQueueSignal.cjs';
import { imageError } from './imageErrors';

type LocalFile = { uri: string; bytes: number };
type Shape = { width: number; height: number; format: string };
type Candidate = LocalFile & Shape;
type VideoShape = Shape & {
  fps: number; durationUs: number; videoMime: string; audioMime: string;
  videoStartUs: number; audioStartUs: number; audioDurationUs: number;
  channels: number; audioTracks: number; videoTracks: number;
};
type NativeMedia = {
  stage(uri: string, limit: number): Promise<LocalFile & { sha256: string; providerMs?: number; readMs?: number }>;
  inspectImage(uri: string): Promise<Shape>;
  sampleImage(uri: string, width: number, height: number, area: boolean): Promise<string>;
  encodeImage(uri: string, width: number, height: number, edge: number, mime: string, quality: number): Promise<Candidate>;
  inspectVideo(uri: string): Promise<VideoShape>;
  sampleVideoFrame(uri: string, timeUs: number, width: number, height: number): Promise<string>;
  transcodeVideo(uri: string, output: string, width: number, height: number, bitrate: number): Promise<void>;
  cancelVideo(output: string): void;
  hashFile(uri: string): Promise<string>;
  temporaryFile(suffix: string): Promise<string>;
  removeFile(uri: string): Promise<boolean>;
};

const native = requireOptionalNativeModule<NativeMedia>('BloomMedia');
export const supportedImageFormats: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
};
export type MediaFingerprint = {
  originalSha256: string;
  optimizedSha256: string;
  policyVersion: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  reason: 'optimized' | 'within-budget' | 'quality' | 'processing-budget' | 'browser-codec';
  fps?: number;
  bitrate?: number;
  duration?: number;
  audio?: boolean;
};

export function discardPreparedMedia(uri: string) {
  return native?.removeFile(uri).catch(() => false);
}

function readWithDeadline<T>(operation: Promise<T>, signal: AbortSignal | undefined, release: (late: T) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = () => {
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      finish();
      reject(signal?.reason ?? new Error('ABORTED'));
    };
    const timer = setTimeout(() => {
      finish();
      reject(imageError('IMAGE_READ_TIMEOUT'));
    }, 30_000);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
    void operation.then(value => {
      if (finished) release(value);
      else {
        finish();
        resolve(value);
      }
    }, error => {
      if (finished) return;
      finish();
      reject(error);
    });
  });
}

function readPixels(sample: string, width: number, height: number) {
  const bytes = toByteArray(sample);
  if (bytes.byteLength !== width * height * 4) throw imageError('IMAGE_DECODE_FAILED');
  const data = new Uint8ClampedArray(bytes);
  return { width, height, data, colorSpace: 'srgb' as const };
}

const remembered = new Set<string>();

// The Web encodes with Canvas. Android uses bounded Bitmap decodes and
// compression, then applies the exact Web quality metrics to both samples.
export type NativeImageTimingPhase = 'provider' | 'read' | 'stage' | 'metadata' | 'decode' | 'encode' | 'quality';
export function prepareNativeImage(uri: string, requestedProfile?: ImageProfile, options: {
  signal?: AbortSignal; maxBytes?: number; onTiming?: (stage: NativeImageTimingPhase, elapsedMs: number) => void;
} = {}): Promise<{ uri: string; fingerprint: MediaFingerprint }> {
  const { signal, maxBytes = limits.learningUploadBytes, onTiming } = options;
  const record = (stage: NativeImageTimingPhase, start: number) => onTiming?.(stage, performance.now() - start);
  const timed = async <T>(stage: NativeImageTimingPhase, work: Promise<T>) => {
    const start = performance.now();
    try { return await work; } finally { record(stage, start); }
  };
  const assess = (reference: ReturnType<typeof readPixels>, candidate: ReturnType<typeof readPixels>, protectText: boolean) => {
    const start = performance.now();
    try { return imageQuality(reference, candidate, protectText); } finally { record('quality', start); }
  };
  const ensureActive = () => {
    if (signal?.aborted) throw signal.reason ?? new Error('ABORTED');
  };
  return queueMediaWork(async () => {
    const module = native;
    if (!module) throw imageError('IMAGE_DECODE_FAILED');
    const temporary = new Set<string>();
    let retained: string | undefined;
    try {
      ensureActive();
      const staged = await timed('stage', readWithDeadline(module.stage(uri, limits.inputBytes), signal,
        late => { void discardPreparedMedia(late.uri); }));
      if (staged.providerMs !== undefined) onTiming?.('provider', staged.providerMs);
      if (staged.readMs !== undefined) onTiming?.('read', staged.readMs);
      temporary.add(staged.uri);
      ensureActive();
      const shape = await timed('metadata', module.inspectImage(staged.uri));
      const { width, height, format } = shape;
      const profile = requestedProfile ?? (format === 'image/png' ? 'document' : 'content');
      const policy = profiles[profile];
      const known = remembered.has(profile + ':' + staged.sha256);
      const matching = Object.hasOwn(supportedImageFormats, format);
      const notPortable = /^image\/(heif|heic|avif|x-heif|x-heic)(-sequence)?$/.test(format);
      if (!matching && !notPortable) throw imageError('IMAGE_UNSUPPORTED_FORMAT');
      // Animated variants should never be converted to a still image.
      if (/-sequence$/.test(format)) throw imageError('IMAGE_UNSUPPORTED_FORMAT');
      let source: Candidate = { ...staged, ...shape };
      let animated = false;
      if (matching && !known) {
        const file = new File(staged.uri);
        const safe = await privateImage({ type: format, arrayBuffer: () => file.arrayBuffer() })
          .catch(() => { throw imageError('IMAGE_FORMAT_INVALID'); });
        animated = safe.animated;
        if ('bytes' in safe.blob) {
          const stripped = await module.temporaryFile('.' + supportedImageFormats[format]);
          temporary.add(stripped);
          new File(stripped).write(safe.blob.bytes);
          source = { ...source, uri: stripped, bytes: safe.blob.bytes.byteLength };
        }
      }
      ensureActive();
      const withinLimit = source.bytes <= maxBytes;
      const long = Math.max(width, height);
      let best: Candidate | undefined = matching && withinLimit ? source : undefined;
      const sourceAlreadyFits = withinLimit && (known || source.bytes <= 180 * 1024 && long <= policy.max);
      if (animated && !best) throw imageError('IMAGE_OPTIMIZE_LIMIT');

      if (!animated && (!best || !sourceAlreadyFits)) {
        const sampleScale = Math.min(1, (profile === 'avatar' || profile === 'thumb' ? 288 : 448) / long);
        const sampleWidth = Math.max(1, Math.round(width * sampleScale));
        const sampleHeight = Math.max(1, Math.round(height * sampleScale));
        const read = async (candidate: Candidate, area = false) =>
          readPixels(await timed('decode', module.sampleImage(candidate.uri, sampleWidth, sampleHeight, area)), sampleWidth, sampleHeight);
        const reference = await read(source);
        const classification = analyzeImage(reference, profile);
        const protectedEdge = withinLimit ? long : Math.min(long, Math.max(2600, Math.round(long * .84)));
        const edge = classification.protectText ? protectedEdge : Math.min(long, policy.max);
        const maxEncodeEdge = Math.floor(Math.sqrt(9e6 / (width * height)) * long);
        if (edge <= maxEncodeEdge || !best) {
          const q = classification.protectText ? .96 : Math.min(.96, policy.q + Math.min(classification.detail, .06));
          const resampleJpeg = !withinLimit && format === 'image/jpeg' && !classification.protectText
            && ['content', 'comment', 'moment'].includes(profile);
          const resizeRejected = new Map<number, Candidate>();

          async function evaluate(plans: Array<[string, number, number]>) {
            for (const [mime, quality, length] of plans) {
              ensureActive();
              const capped = Math.max(1, Math.min(length, maxEncodeEdge));
              const candidate = await timed('encode', module!.encodeImage(source.uri, width, height, capped, mime, Math.round(quality * 100)));
              temporary.add(candidate.uri);
              ensureActive();
              if (candidate.bytes <= maxBytes && (!best || candidate.bytes < best.bytes)) {
                const metrics = assess(reference, await read(candidate), classification.protectText);
                if (metrics.accepted) {
                  if (best && best.uri !== source.uri) {
                    await discardPreparedMedia(best.uri);
                    temporary.delete(best.uri);
                  }
                  best = candidate;
                  continue;
                }
                if (resampleJpeg && capped < long && capped >= Math.min(policy.max, long) && !resizeRejected.has(capped)) {
                  resizeRejected.set(capped, candidate);
                  continue;
                }
              }
              await discardPreparedMedia(candidate.uri);
              temporary.delete(candidate.uri);
            }
          }

          const stillFormat = format === 'image/png' || format === 'image/webp' || classification.alpha ? 'image/png' : 'image/jpeg';
          await evaluate(classification.protectText
            ? [['image/webp', q, edge], [stillFormat, q, edge]]
            : [['image/webp', q, edge], ['image/webp', Math.max(policy.min, q - .09), edge],
              [stillFormat, q, edge], ['image/webp', q, Math.round(edge * .9)]]);
          if (!best && format === 'image/jpeg') {
            const high = Math.min(long, maxEncodeEdge);
            await evaluate([
              ['image/jpeg', .82, high], ['image/jpeg', .74, high],
              ['image/webp', .82, high], ['image/webp', .72, high],
              ['image/jpeg', .85, Math.round(high * .92)], ['image/jpeg', .9, Math.round(high * .8)],
            ]);
          }
          if (!best && resizeRejected.size) {
            const normalized = await read(source, true);
            for (const candidate of [...resizeRejected.values()].sort((a, b) => a.bytes - b.bytes)) {
              ensureActive();
              if (assess(normalized, await read(candidate, true), false).accepted) {
                best = candidate;
                break;
              }
            }
          }
        }
      }
      ensureActive();
      if (!best) throw imageError('IMAGE_OPTIMIZE_LIMIT');
      const optimizedSha256 = best.uri === staged.uri ? staged.sha256 : await module.hashFile(best.uri);
      ensureActive();
      retained = best.uri;
      if (remembered.size >= 128) {
        const oldest = remembered.values().next().value;
        if (oldest) remembered.delete(oldest);
      }
      remembered.add(profile + ':' + optimizedSha256);
      return { uri: retained, fingerprint: {
        originalSha256: staged.sha256, optimizedSha256, policyVersion: adaptivePolicyVersion,
        format: best.format, bytes: best.bytes, width: best.width, height: best.height,
        reason: best.uri === source.uri ? 'within-budget' : 'optimized',
      } };
    } finally {
      for (const path of temporary) if (path !== retained) await discardPreparedMedia(path);
    }
  }, mediaQueueSignal(signal));
}

export function prepareNativeVideo(uri: string, options: { signal?: AbortSignal; maxBytes?: number } = {}):
  Promise<{ uri: string; fingerprint: MediaFingerprint }> {
  const { signal, maxBytes = videoPolicy.videoBytes } = options;
  const ensureActive = () => { if (signal?.aborted) throw signal.reason ?? new Error('ABORTED'); };
  return queueMediaWork(async () => {
    const module = native;
    if (!module) throw new Error('VIDEO_DECODE_FAILED');
    ensureActive();
    const source = await readWithDeadline(module.stage(uri, videoPolicy.inputBytes), signal,
      late => { void discardPreparedMedia(late.uri); });
    let target: string | undefined;
    let keep: string | undefined;
    try {
      ensureActive();
      const shape = await module.inspectVideo(source.uri);
      const { width, height, fps, durationUs } = shape;
      if (width < 2 || height < 2 || durationUs <= 0) throw new Error('VIDEO_DECODE_FAILED');
      const duration = durationUs / 1e6;
      const bitrate = Math.round(source.bytes * 8 / duration);
      const compatible = shape.format === 'video/mp4' && shape.videoMime === 'video/avc'
        && (!shape.audioTracks || shape.audioMime === 'audio/mp4a-latm');

      let candidate: { file: LocalFile; video: VideoShape } | undefined;
      let reason: MediaFingerprint['reason'] = 'within-budget';
      const inBudget = compatible && source.bytes <= maxBytes && bitrate < 900_000 && Math.max(width, height) <= 1280;
      if (!inBudget && duration <= videoPolicy.maxDuration && width * height <= videoPolicy.maxTranscodePixels
          && fps > 0 && fps <= 90 && shape.audioTracks <= 1 && shape.videoTracks === 1) {
        const long = Math.max(width, height);
        const sw = Math.max(2, Math.round(width * 256 / long));
        const sh = Math.max(2, Math.round(height * 256 / long));
        const sample = async (file: string, video: VideoShape) => {
          const frames = [];
          for (const fraction of [.25, .26, .70]) {
            ensureActive();
            const timeUs = Math.max(0, video.videoStartUs) + video.durationUs * fraction;
            frames.push(readPixels(await module.sampleVideoFrame(file, timeUs, sw, sh), sw, sh));
          }
          return frames;
        };
        try {
          const reference = await sample(source.uri, shape);
          const classification = analyzeImage(reference[0], 'moment');
          const motion = 1 - imageQuality(reference[0], reference[1], false).ssim;
          const longLimit = classification.protectText ? long : motion > .12 ? 1920 : 1280;
          const scale = Math.min(1, longLimit / long);
          const w = Math.max(2, Math.floor(width * scale / 2) * 2);
          const h = Math.max(2, Math.floor(height * scale / 2) * 2);
          const density = classification.protectText ? .10 : motion > .12 ? .14 : .08;
          const targetRate = Math.round(Math.max(280_000, Math.min(w * h * fps * density * (1 + classification.detail),
            bitrate * .86, maxBytes * 8 / duration - 192_000, 50_000_000)));
          const output = await module.temporaryFile('.mp4');
          target = output;
          const cancel = () => module.cancelVideo(output);
          ensureActive();
          signal?.addEventListener('abort', cancel, { once: true });
          try {
            await module.transcodeVideo(source.uri, output, w, h, targetRate);
          } finally {
            signal?.removeEventListener('abort', cancel);
          }
          ensureActive();
          const bytes = new File(output).size;
          if (bytes && bytes <= maxBytes && (!compatible || bytes < source.bytes)) {
            const after = await module.inspectVideo(output);
            const tolerance = Math.max(65_000, 2e6 / fps);
            const nearly = (a: number, b: number) => Math.abs(a - b) <= tolerance;
            const timing = nearly(after.durationUs, durationUs) && after.audioTracks === shape.audioTracks
              && after.videoTracks === shape.videoTracks && after.fps > 0 && after.fps <= fps * 1.04 + .1
              && (!shape.audioTracks || after.audioMime === 'audio/mp4a-latm' && after.channels === shape.channels
                && nearly(after.audioStartUs - after.videoStartUs, shape.audioStartUs - shape.videoStartUs)
                && nearly(after.audioDurationUs, shape.audioDurationUs));
            if (timing && after.videoMime === 'video/avc' && after.width <= width && after.height <= height
                && Math.abs(after.width / after.height - width / height) <= .012) {
              const frames = await sample(output, after);
              if (frames.every((frame, index) => {
                const metric = imageQuality(reference[index], frame, classification.protectText);
                return metric.ssim >= (classification.protectText ? .965 : .93)
                  && metric.edgeDeviation <= (classification.protectText ? .20 : .42) && metric.colorDeviation <= 8;
              })) candidate = { file: { uri: output, bytes }, video: after };
            }
            reason = candidate ? 'optimized' : 'quality';
          }
        } catch {
          ensureActive();
          reason = 'browser-codec';
        }
      } else if (!inBudget) reason = 'processing-budget';

      ensureActive();
      if (!candidate && (!compatible || source.bytes > maxBytes)) throw new Error('VIDEO_OPTIMIZE_LIMIT');
      const file = candidate?.file ?? source;
      const video = candidate?.video ?? shape;
      const optimizedSha256 = candidate ? await module.hashFile(file.uri) : source.sha256;
      ensureActive();
      keep = file.uri;
      return { uri: file.uri, fingerprint: {
        originalSha256: source.sha256, optimizedSha256, policyVersion: adaptivePolicyVersion, format: 'video/mp4',
        bytes: file.bytes, width: video.width, height: video.height, fps: video.fps, duration: video.durationUs / 1e6,
        bitrate: Math.round(file.bytes * 8e6 / video.durationUs), audio: video.audioTracks > 0, reason,
      } };
    } finally {
      if (keep !== source.uri) await discardPreparedMedia(source.uri);
      if (target && keep !== target) await discardPreparedMedia(target);
    }
  }, mediaQueueSignal(signal));
}
