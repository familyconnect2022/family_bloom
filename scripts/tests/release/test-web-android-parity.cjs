'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(root, file));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const media = '../../../src/services/media/adaptive/';
const { adaptivePolicyVersion, limits, profiles, videoPolicy } = require(media + 'bloomMediaPolicy.cjs');
const { analyzeImage, imageQuality } = require(media + 'imageQuality.cjs');
const { queueMediaWork } = require(media + 'mediaWorkQueue.cjs');
const { mediaQueueSignal } = require(media + 'mediaQueueSignal.cjs');
const { privateImage } = require(media + 'imageMetadata.cjs');
const { transferNativeArticleImage } = require('../../../src/features/learning/familyDocument/nativeArticleImageTransfer.cjs');

const webCommit = '196a717d7037d5b20e4ac026a2b28a9e77426daf';

test('Android ships exact verified Web policy, quality metrics, work queue and Editor artifact', () => {
  const origin = JSON.parse(read('assets/editor/bundle-provenance.json'));
  const html = read('assets/editor/family-editor.html');
  assert.equal(origin.webCommit, webCommit);
  assert.equal(origin.githubActionsRun, 49195021566);
  assert.equal(origin.workflowCommit, '50c4a8b02977351f45c496903fd1e8a7750ec365');
  assert.equal(origin.provider, 'github-actions');
  assert.equal(origin.foregroundProtocol, 1);
  assert.ok(html.includes(Buffer.from('familyBloomSetForeground')));
  assert.ok(html.includes(Buffer.from('SYNC_DEFERRED')));
  assert.equal(origin.sha256, hash(html));
  assert.equal(origin.bytes, html.byteLength);
  assert.equal(adaptivePolicyVersion, 'adaptive-v1');
  assert.equal(limits.learningUploadBytes, 2 * 1024 * 1024);
  assert.equal(videoPolicy.videoBytes, 70 * 1024 * 1024);
  assert.equal(profiles.document.q, .96);

  for (const [file, digest] of Object.entries(require('./web-android-media-contract.json').modules)) {
    assert.equal(hash(read('src/services/media/adaptive/' + file)), digest, file);
  }
});

function pixels(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(pixel(x, y), (y * width + x) * 4);
  return { width, height, data };
}

test('quality policy rejects missing small strokes and changed alpha even when dimensions match', () => {
  const lineArt = pixels(48, 32, (x, y) => {
    const value = (x % 8 === 2 && y % 8 > 1 && y % 8 < 6 || y % 8 === 2 && x % 8 > 2) ? 20 : 245;
    return [value, value, value, 255];
  });
  const blurred = pixels(48, 32, () => [240, 240, 240, 255]);
  const transparent = pixels(48, 32, () => [240, 240, 240, 120]);
  assert.equal(analyzeImage(lineArt, 'document').protectText, true);
  assert.equal(imageQuality(lineArt, lineArt, true).accepted, true);
  assert.equal(imageQuality(lineArt, blurred, true).accepted, false);
  assert.equal(imageQuality(blurred, transparent, false).accepted, false);
});

test('Android marker adapter strips JPEG location metadata and keeps rotation without touching the input', async () => {
  const original = Uint8Array.from([
    255,216,255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0,
    255,225,0,8,71,80,83,32,88,89,255,218,0,8,1,1,0,0,63,0,0,255,217,
  ]);
  const untouched = new Uint8Array(original);
  const parsed = await privateImage({ type: 'image/jpeg', arrayBuffer: async () => original.buffer });
  assert.equal(parsed.animated, false);
  assert.ok(parsed.blob.bytes.byteLength < original.byteLength);
  assert.equal(parsed.blob.bytes[30], 6);
  assert.deepEqual(original, untouched);
  assert.equal(Buffer.from(parsed.blob.bytes).includes('GPS XY'), false);
});

test('media queue drops cancelled work and serializes the next image or video', async () => {
  let release;
  const running = queueMediaWork(() => new Promise(resolve => { release = resolve; }));
  const ctrl = new AbortController();
  const legacySignal = {
    get aborted() { return ctrl.signal.aborted; },
    addEventListener: ctrl.signal.addEventListener.bind(ctrl.signal),
    removeEventListener: ctrl.signal.removeEventListener.bind(ctrl.signal),
  };
  const cancelled = queueMediaWork(() => assert.fail('cancelled work ran'), mediaQueueSignal(legacySignal));
  const queued = queueMediaWork(async () => 'ready');
  ctrl.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  await assert.rejects(queueMediaWork(() => assert.fail('aborted work ran'), mediaQueueSignal(legacySignal)), { name: 'AbortError' });
  release();
  await running;
  assert.equal(await queued, 'ready');
});

function exercise({ existing = false, invalid = false, lost = false } = {}) {
  const assetId = 'a'.repeat(64);
  const source = Buffer.from([255, 216, 255, 217]);
  const body = { action: 'uploadLocalArticleMedia', draftId: 'm', expectedRevision: 2, traceId: 'tx',
    dataUrl: 'data:image/jpeg;base64,' + source.toString('base64') };
  const calls = [];
  const ticket = { cloudName: 'example', apiKey: 'key', signature: 'b'.repeat(40), params: {
    allowed_formats: 'jpg', overwrite: 'false', public_id: 'family_bloom/editor_private/' + (invalid ? 'other' : assetId),
    timestamp: 1, type: 'authenticated',
  } };
  const run = () => transferNativeArticleImage(body, async data => {
    calls.push(data);
    assert.equal(data.draftId, body.draftId);
    assert.equal(Object.hasOwn(data, 'dataUrl'), false);
    return data.action.startsWith('prepare') ? { assetId, upload: existing ? null : ticket } : { assetId };
  }, async data => {
    assert.equal(data.bytes, source.length);
    assert.deepEqual(Buffer.from(data.base64, 'base64'), source);
    return { bytes: source.length, digest: hash(source), dispose: async () => { calls.push('disposed'); } };
  }, async () => {
    calls.push('binary transfer');
    if (lost) throw new Error('reply lost');
  }, new AbortController().signal);
  return { calls, run, assetId };
}

test('signed Android article transfer confirms a lost response without resending image bytes', async () => {
  const { calls, run, assetId } = exercise({ lost: true });
  assert.deepEqual(await run(), { ok: true, assetId });
  assert.deepEqual(calls.map(x => x.action ?? x), [
    'prepareLocalArticleMediaUpload', 'binary transfer', 'confirmLocalArticleMediaUpload', 'disposed',
  ]);
});

test('signed transfer reuses confirmed images and rejects tickets scoped to another asset', async () => {
  const reuse = exercise({ existing: true });
  await reuse.run();
  assert.deepEqual(reuse.calls.map(x => x.action ?? x), ['prepareLocalArticleMediaUpload', 'disposed']);
  const invalid = exercise({ invalid: true });
  await assert.rejects(invalid.run(), { code: 'INVALID_IMAGE' });
  assert.deepEqual(invalid.calls.map(x => x.action ?? x), ['prepareLocalArticleMediaUpload', 'disposed']);
});

test('C12 personal covers observe both scroll axes and keep the shared catalog cache',()=>{
 const source=read('src/features/learning/FamilyArticles.tsx').toString();
 assert.match(source,/viewport.observe\(cb=>anchor.current\?\.measureInWindow\(cb\),\(\)=>setSeen\(true\)\)/);
 assert.match(source,/auto=\{needed\}/);
 assert.equal(source.split('onScroll={shelf.refresh}').length-1,2);
 const {nearViewport}=require('../../../src/media/articleReaderPolicy.cjs');
 const root={x:0,y:0,width:360,height:640};
 const card={x:10,y:60,width:202,height:130};
 assert.equal(nearViewport(card,root),true);
 assert.equal(nearViewport({...card,x:410},root),false);
 assert.equal(nearViewport({...card,y:1200},root),false);
 const quality=require(media+'imageQuality.cjs');
 const fresh=quality.createImageQualityEngine();
 const input=pixels(32,32,()=>[64,64,64,255]);
 assert.deepEqual(fresh.analyzeImage(input,'document'),quality.analyzeImage(input,'document'));
});
