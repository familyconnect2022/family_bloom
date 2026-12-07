import { useCallback, useEffect, useRef, useState } from 'react';
import type { MediaFile } from '../../types';
import { imageIssue } from '../../services/media/adaptive/imageErrors';
import {
  discardPreparedMedia, prepareNativeImage, prepareNativeVideo, supportedImageFormats,
} from '../../services/media/adaptive/nativeMedia';

type State = 'ready' | 'preparing' | 'error';
type Prepared = { source: string; output: MediaFile };
type FileState = { state: 'preparing' | 'error'; message?: string };

export function usePreparedMomentFiles() {
  const [files, setList] = useState<MediaFile[]>([]);
  const [status, setStatus] = useState<State>('ready');
  const [fileStates, setFileStates] = useState<Record<string, FileState>>({});
  const current = useRef<MediaFile[]>([]);
  const ready = useRef<MediaFile[] | null>([]);
  const prepared = useRef(new Map<string, Prepared>());
  const flight = useRef<AbortController | null>(null);

  useEffect(() => () => flight.current?.abort(), []);

  const setFiles = useCallback((value: MediaFile[] | ((old: MediaFile[]) => MediaFile[])) => {
    const next = typeof value === 'function' ? value(current.current) : value;
    flight.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    flight.current = controller;
    current.current = [...next];
    setList(current.current);
    const nextSources = new Map(next.map(file => [file.id, file.uri]));
    for (const [id, entry] of prepared.current) {
      // A publication or draft operation may still hold the optimized file.
      // The native cache expires old files independently of the composer UI.
      if (nextSources.get(id) !== entry.source) prepared.current.delete(id);
    }
    const pending = next.filter(file => !prepared.current.has(file.id));
    const finalize = () => {
      const seen = new Set<string>();
      const selected = next.flatMap(file => {
        const output = prepared.current.get(file.id)?.output;
        if (!output) return [];
        const digest = output.mediaOptimization?.optimizedSha256 ?? output.id;
        if (seen.has(digest)) return [];
        seen.add(digest);
        return [output];
      });
      const complete = next.every(file => prepared.current.has(file.id));
      ready.current = complete ? selected : null;
      setStatus(complete ? 'ready' : 'error');
    };
    const pendingStates: Record<string, FileState> = Object.fromEntries(pending.map(file => [file.id, { state: 'preparing' }]));
    setFileStates(pendingStates);
    if (!pending.length) {
      finalize();
      return;
    }
    ready.current = null;
    setStatus('preparing');
    void (async () => {
      for (const file of pending) {
        if (signal.aborted) return;
        try {
          const result = file.type === 'video'
            ? await prepareNativeVideo(file.uri, { signal })
            : await prepareNativeImage(file.uri, 'moment', { signal });
          if (signal.aborted) {
            await discardPreparedMedia(result.uri);
            return;
          }
          const m = result.fingerprint;
          const ext = file.type === 'video' ? 'mp4' : supportedImageFormats[m.format];
          prepared.current.set(file.id, { source: file.uri, output: {
            ...file,
            uri: result.uri,
            mimeType: m.format,
            fileName: 'bloom.' + ext,
            fileSize: m.bytes,
            width: m.width,
            height: m.height,
            duration: m.duration === undefined ? file.duration : Math.round(m.duration * 1000),
            mediaOptimization: m,
          } });
          delete pendingStates[file.id];
        } catch (error) {
          if (signal.aborted) return;
          const message = file.type === 'video' ? 'Chưa chuẩn bị được video. Thử MP4 H.264 hoặc chọn lại tệp.'
            : imageIssue(error).message;
          pendingStates[file.id] = { state: 'error', message };
        }
        setFileStates({ ...pendingStates });
      }
      if (!signal.aborted) finalize();
    })();
  }, []);

  const getReadyFiles = useCallback(() => ready.current && [...ready.current], []);
  const cancelPreparation = useCallback(() => {
    flight.current?.abort();
    setFiles(current.current.filter(file => prepared.current.has(file.id)));
  }, [setFiles]);
  return { files, setFiles, status, fileStates, cancelPreparation, getReadyFiles };
}
