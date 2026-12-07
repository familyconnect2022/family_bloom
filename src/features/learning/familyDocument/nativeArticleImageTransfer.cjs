'use strict';

const formats = { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif' };
const fail = code => Object.assign(new Error(code), { code });
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

async function transferNativeArticleImage(body, request, stage, upload, signal) {
  const { dataUrl, draftId, expectedRevision, traceId } = body;
  const match = typeof dataUrl === 'string' && /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match || match[2].length % 4 !== 0 || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
    throw fail('INVALID_IMAGE');
  const [, kind, base64] = match;
  const format = formats[kind];
  const bytes = base64.length / 4 * 3 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  if (bytes < 1 || bytes > 2 * 1024 * 1024) throw fail('EDITOR_IMAGE_TOO_LARGE');
  const file = await stage({ base64, kind, format, bytes });
  const assertActive = () => { if (signal.aborted) throw fail('REQUEST_TIMEOUT'); };
  const gateway = (action, fields) => request({ action, draftId, expectedRevision, traceId, ...fields }, signal);
  try {
    assertActive();
    if (file.bytes !== bytes || !isDigest(file.digest)) throw fail('INVALID_IMAGE');
    const prepared = await gateway('prepareLocalArticleMediaUpload', { format, bytes, digest: file.digest });
    const assetId = prepared?.assetId;
    if (!isDigest(assetId)) throw fail('INVALID_IMAGE');
    if (prepared.upload === null) return { ok: true, assetId };
    const ticket = prepared.upload;
    const params = ticket?.params;
    if (typeof ticket?.cloudName !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(ticket.cloudName) ||
        typeof ticket.apiKey !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(ticket.apiKey) ||
        typeof ticket.signature !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(ticket.signature) ||
        !params || Object.keys(params).sort().join(',') !== 'allowed_formats,overwrite,public_id,timestamp,type' ||
        params.public_id !== 'family_bloom/editor_private/' + assetId || params.type !== 'authenticated' ||
        params.overwrite !== 'false' || params.allowed_formats !== format || !Number.isSafeInteger(params.timestamp))
      throw fail('INVALID_IMAGE');

    assertActive();
    let uploadError;
    try {
      await upload(file, ticket, signal);
    } catch (error) {
      uploadError = error;
    }

    // A lost upload response can still correspond to a successful write.
    assertActive();
    try {
      const confirmed = await gateway('confirmLocalArticleMediaUpload', { assetId });
      if (confirmed?.assetId !== assetId) throw fail('INVALID_IMAGE');
      return { ok: true, assetId };
    } catch (error) {
      if (uploadError && error?.code === 'ARTICLE_MEDIA_NOT_UPLOADED') throw uploadError;
      throw error;
    }
  } finally {
    await file.dispose();
  }
}

module.exports = { transferNativeArticleImage };
