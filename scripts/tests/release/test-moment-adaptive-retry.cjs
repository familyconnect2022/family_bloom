'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const { sha256 } = require('../../../src/features/learning/familyDocument/nativePublishJournal.cjs');

function simulateMomentTransfer() {
  const assets = new Map();
  const calls = { create: 0, transfer: 0, confirm: 0 };
  const file = {
    id: 'photo', uri: 'file:///prepared.jpg', fileName: 'prepared.jpg', type: 'image', mimeType: 'image/jpeg',
    mediaOptimization: {
      optimizedSha256: 'a'.repeat(64), originalSha256: 'b'.repeat(64), policyVersion: 'adaptive-v1',
      bytes: 110, format: 'image/jpeg', width: 20, height: 30, reason: 'optimized',
    },
  };
  const context = { ownerUid: 'owner', familyId: 'house', entityId: 'post', purpose: 'moment', entityType: 'moment', category: 'moments' };
  const provider = {
    secureUrl: 'https://res.cloudinary.com/bloom/image/upload/id.jpg',
    publicId: 'moments/asset', resourceType: 'image',
  };
  const modules = {
    '@react-native-firebase/firestore': {
      doc: (_db, name) => name,
      getFirestore: () => ({}),
      getDocFromServer: async id => ({ exists: () => assets.has(id), data: () => assets.get(id) }),
      setDoc: async (id, value) => { calls.create++; assets.set(id, { ...value }); },
      updateDoc: async (id, value) => assets.set(id, { ...assets.get(id), ...value }),
    },
    '../firebase/firestorePaths': { FIRESTORE_PATHS: { mediaAsset: id => id } },
    '../../utils/firestore': { removeUndefinedDeep: value => value },
    '../../types/errors': { AppError: Error },
    '../../features/learning/familyDocument/nativePublishJournal.cjs': { sha256 },
    './adaptive/nativeMedia': {},
    './cloudinaryService': { cloudinaryService: { upload: async () => {
      calls.transfer++;
      throw new Error('CLOUDINARY_UPLOAD_NETWORK');
    } } },
    './momentMediaApi': { momentMediaApi: { confirmUpload: async () => {
      if (++calls.confirm === 1) throw new Error('MOMENT_MEDIA_API_NETWORK');
      return provider;
    } } },
  };
  const source = fs.readFileSync(path.resolve(__dirname, '../../../src/services/media/mediaService.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exported = {};
  new Function('require', 'exports', outputText)(name => {
    assert.ok(Object.hasOwn(modules, name), 'test dependency ' + name);
    return modules[name];
  }, exported);
  return { ...exported, file, context, calls, assets, provider };
}

test('Moment retry reconciles the same digest and asset before sending binary again', async () => {
  const { mediaService, momentContentId, file, context, calls, assets, provider } = simulateMomentTransfer();
  const id = momentContentId(file, context);
  await assert.rejects(mediaService.uploadManaged(file, context), { message: 'MOMENT_MEDIA_API_NETWORK' });
  assert.equal(assets.get(id)?.status, 'uploading');
  const complete = await mediaService.uploadManaged(file, context);
  assert.equal(complete.asset.id, id);
  assert.equal(complete.result.publicId, provider.publicId);
  assert.equal(assets.get(id)?.status, 'uploaded');
  assert.deepEqual(calls, { create: 1, transfer: 1, confirm: 2 });
  assert.notEqual(momentContentId(file, { ...context, familyId: 'other-house' }), id);
});

test('Moment retry rejects an existing reservation owned by another account', async () => {
  const { mediaService, momentContentId, file, context, calls, assets } = simulateMomentTransfer();
  const id = momentContentId(file, context);
  assets.set(id, { id, ownerUid: 'another-owner', familyId: context.familyId });
  await assert.rejects(mediaService.uploadManaged(file, context), { message: 'MOMENT_MEDIA_IDENTITY_MISMATCH' });
  assert.deepEqual(calls, { create: 0, transfer: 0, confirm: 0 });
});
