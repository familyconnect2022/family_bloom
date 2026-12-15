const __legacyScriptsDir = require('node:path').resolve(__dirname, '..', '..');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ts = require('typescript');
const assert = require('assert');

const root = path.resolve(__legacyScriptsDir, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-shared-realtime-'));
const files = [
  'src/diagnostics/metroLogging.ts',
  'src/services/realtime/sharedRealtimeRegistry.ts',
];
for (const rel of files) {
  const source = fs.readFileSync(path.join(root, rel), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: rel,
  }).outputText;
  const target = path.join(out, rel.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, js);
}

const inspector='src/services/performance/dataInspector.cjs';
fs.mkdirSync(path.dirname(path.join(out,inspector)),{recursive:true});
fs.copyFileSync(path.join(root,inspector),path.join(out,inspector));
const policy='src/services/performance/cachePolicy.cjs';fs.copyFileSync(path.join(root,policy),path.join(out,policy));
const delivery='src/services/performance/listenerDelivery.cjs';fs.copyFileSync(path.join(root,delivery),path.join(out,delivery));

const { subscribeSharedRealtime, sharedRealtimeRegistryDebug } = require(path.join(out, 'src/services/realtime/sharedRealtimeRegistry.js'));

let starts = 0;
let stops = 0;
let emitData;
let emitError;
const valuesA = [];
const valuesB = [];
const errors = [];
const start = (onData, onError) => {
  starts += 1;
  emitData = onData;
  emitError = onError;
  return () => { stops += 1; };
};

const stopA = subscribeSharedRealtime({
  key: 'family:a:query', listenerName: 'test.query', start,
  onData: value => valuesA.push(value), onError: error => errors.push(error),
});
const stopB = subscribeSharedRealtime({
  key: 'family:a:query', listenerName: 'test.query', start,
  onData: value => valuesB.push(value), onError: error => errors.push(error),
});
assert.equal(starts, 1, 'identical subscribers must open one underlying listener');
emitData({ n: 1 });
assert.deepEqual(valuesA, [{ n: 1 }]);
assert.deepEqual(valuesB, [{ n: 1 }]);

const valuesLate = [];
const stopLate = subscribeSharedRealtime({
  key: 'family:a:query', listenerName: 'test.query', start,
  onData: value => valuesLate.push(value),
});
assert.equal(starts, 1, 'late subscriber must reuse listener');
assert.deepEqual(valuesLate, [{ n: 1 }], 'late subscriber must receive latest snapshot immediately');

emitError(new Error('temporary'));
assert.equal(errors.length, 2, 'error must fan out to subscribers with error handlers');
stopA();
stopB();
assert.equal(stops, 0, 'underlying listener must stay alive while one subscriber remains');
stopLate();
assert.equal(stops, 1, 'last subscriber must release underlying listener exactly once');
assert.deepEqual(sharedRealtimeRegistryDebug.activeKeys(), []);

let secondStarts = 0;
const stopOther = subscribeSharedRealtime({
  key: 'family:b:query',
  start: () => { secondStarts += 1; return () => {}; },
  onData: () => {},
});
assert.equal(secondStarts, 1, 'different family/query key must own an independent listener');
stopOther();
sharedRealtimeRegistryDebug.clearForTests();

// Same-key reopen after account/family reset must reject old data, errors and releases.
let oldData,oldError,newData,newStops=0;
const received=[],receivedErrors=[];
const staleStop=subscribeSharedRealtime({key:'scope:key',start:(data,error)=>{
 oldData=data;oldError=error;return ()=>{data('during-unsubscribe');};
},onData:()=>{}});
sharedRealtimeRegistryDebug.clearForTests();
const freshStop=subscribeSharedRealtime({key:'scope:key',start:data=>{
 newData=data;return ()=>{newStops++;};
},onData:v=>received.push(v),onError:e=>receivedErrors.push(e)});
oldData('stale');oldError(Error('stale'));staleStop();
assert.deepEqual(received,[]);assert.deepEqual(receivedErrors,[]);
assert.equal(sharedRealtimeRegistryDebug.snapshot()[0].subscribers,1);
newData('fresh');assert.deepEqual(received,['fresh']);freshStop();assert.equal(newStops,1);

// Reset during a synchronous initial callback must stop the detached transport.
let detachedStops=0;
subscribeSharedRealtime({key:'sync-reset',start:data=>{
 data('first');return ()=>{detachedStops++;};
},onData:()=>sharedRealtimeRegistryDebug.clearForTests()});
assert.equal(detachedStops,1);assert.deepEqual(sharedRealtimeRegistryDebug.activeKeys(),[]);

// Reopening during old transport unsubscribe must not be erased by reset.
let replacementStop;
subscribeSharedRealtime({key:'reentrant',start:()=>()=>{
 replacementStop=subscribeSharedRealtime({key:'reentrant',start:()=>()=>{},onData:()=>{}});
},onData:()=>{}});
sharedRealtimeRegistryDebug.clearForTests();
assert.deepEqual(sharedRealtimeRegistryDebug.activeKeys(),['reentrant']);
replacementStop();assert.deepEqual(sharedRealtimeRegistryDebug.activeKeys(),[]);
let deniedData,deniedError,deniedStops=0;
 const denial=Object.assign(Error('denied'),{code:'firestore/permission-denied'});
 const deniedStop=subscribeSharedRealtime({key:'denied',start:(data,error)=>{deniedData=data;deniedError=error;return ()=>{deniedStops++;};},onData:()=>{}});
 deniedData('private');deniedError(denial);assert.equal(deniedStops,1);deniedData('late');
 const replay=[],failure=[];
 const deniedLateStop=subscribeSharedRealtime({key:'denied',start:()=>{throw Error('must share');},onData:v=>replay.push(v),onError:e=>failure.push(e)});
 assert.deepEqual(replay,[]);assert.deepEqual(failure,[denial]);
 deniedStop();deniedLateStop();assert.equal(deniedStops,1);
 let viewEmit,viewError,viewStops=0;
 const viewValues=[],viewErrors=[];
 const bad=subscribeSharedRealtime({key:'view',start:(data,error)=>{viewEmit=data;viewError=error;return()=>viewStops++;},onData:()=>{throw Error('view');},onError:e=>viewErrors.push(e.message)});
 const good=subscribeSharedRealtime({key:'view',start:()=>{throw Error('must share');},onData:v=>viewValues.push(v)});
 viewEmit(1);viewEmit(2);assert.deepEqual(viewValues,[1,2]);assert.deepEqual(viewErrors,['view','view']);assert.equal(viewStops,0);
 viewError(denial);assert.equal(viewStops,1);bad();good();assert.equal(viewStops,1);
 let syncStops=0;
 const sync=subscribeSharedRealtime({key:'sync-denial',start:(_,error)=>{error(denial);return()=>syncStops++;},onData:()=>{}});
 assert.equal(syncStops,1);sync();assert.equal(syncStops,1);
 // The physical owner must not persist a detached snapshot before the registry rejects it.
 let detachedWrite,detachedError;const cacheWrites=[];
 const releaseOwner=subscribeSharedRealtime({key:'cache-owner',start:(data,error,isCurrent)=>{
  detachedWrite=value=>{if(isCurrent()){cacheWrites.push(value);data(value);}};
  detachedError=()=>{if(isCurrent()){cacheWrites.push('denial');error(denial);}};
  return()=>{};
 },onData:()=>{}});
 detachedWrite('current');sharedRealtimeRegistryDebug.clearForTests();
 const replacement=subscribeSharedRealtime({key:'cache-owner',start:()=>()=>{},onData:()=>{}});
 detachedWrite('old');detachedError();releaseOwner();
 assert.deepEqual(cacheWrites,['current']);replacement();
 fs.rmSync(out,{recursive:true,force:true});
console.log('Shared realtime registry runtime tests: PASS');
