import { requireOptionalNativeModule } from 'expo-modules-core';
import { File } from 'expo-file-system';
import * as Legacy from 'expo-file-system/legacy';
import { transferNativeArticleImage } from './nativeArticleImageTransfer.cjs';
import { nativeDraftRequest } from './draftRequest';

const media = requireOptionalNativeModule<{
  temporaryFile(suffix: string): Promise<string>;
  removeFile(uri: string): Promise<boolean>;
  hashFile(uri: string): Promise<string>;
}>('BloomMedia');
const fail = (code: string) => Object.assign(new Error(code), { code });

export function uploadNativeArticleImage(uid: string, familyId: string, body: Record<string, unknown>, signal: AbortSignal) {
  const module = media;
  if (!module) return Promise.reject(fail('ARTICLE_MEDIA_UPLOAD_FAILED'));
  return transferNativeArticleImage(body, (data, cancel) => nativeDraftRequest(uid, familyId, data, cancel),
    async ({ base64, kind, format }) => {
      const uri = await module.temporaryFile('.' + format);
      const dispose = async () => { await module.removeFile(uri).catch(() => false); };
      try {
        await Legacy.writeAsStringAsync(uri, base64, { encoding: Legacy.EncodingType.Base64 });
        const bytes = new File(uri).size;
        return { uri, mime: 'image/' + kind, bytes, digest: await module.hashFile(uri), dispose };
      } catch (error) {
        await dispose();
        throw error;
      }
    },
    async (file, ticket, cancel) => {
      const upload = Legacy.createUploadTask('https://api.cloudinary.com/v1_1/' + ticket.cloudName + '/image/upload', file.uri, {
        httpMethod: 'POST', uploadType: Legacy.FileSystemUploadType.MULTIPART, fieldName: 'file', mimeType: file.mime,
        parameters: {
          api_key: ticket.apiKey,
          signature: ticket.signature,
          ...Object.fromEntries(Object.entries(ticket.params).map(([key, value]) => [key, String(value)])),
        },
      });
      const stop = () => { void upload.cancelAsync().catch(() => {}); };
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; stop(); }, 50_000);
      cancel.addEventListener('abort', stop, { once: true });
      try {
        const response = await upload.uploadAsync().catch(() => {
          throw fail(timedOut ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR');
        });
        if (timedOut) throw fail('REQUEST_TIMEOUT');
        if (!response || response.status < 200 || response.status >= 300) throw fail('ARTICLE_MEDIA_UPLOAD_FAILED');
      } finally {
        clearTimeout(timer);
        cancel.removeEventListener('abort', stop);
      }
    }, signal);
}
