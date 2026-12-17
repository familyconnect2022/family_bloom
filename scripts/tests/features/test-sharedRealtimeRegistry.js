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
  'src/services/calendar/calendarService.ts',
  'src/constants/dataLimits.ts',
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

const { subscribeSharedRealtime, sharedRealtimeRegistryDebug, setSharedRealtimeSuspendedWhere } = require(path.join(out, 'src/services/realtime/sharedRealtimeRegistry.js'));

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

 // A scoped write suspends replay and the physical transport, not the subscribers.
 const key='write-scope',same=k=>k===key;
 let active=0,peak=0,startsDuringWrite=0,stopsDuringWrite=0;
 const transports=[],aValues=[],bValues=[],lateValues=[];
 const startWrite=(data,error,isCurrent)=>{
  startsDuringWrite++;active++;peak=Math.max(peak,active);
  transports.push({data,error,isCurrent});
  return ()=>{active--;stopsDuringWrite++;data('during-stop');};
 };
 const a=subscribeSharedRealtime({key,start:startWrite,onData:v=>aValues.push(v)});
 const b=subscribeSharedRealtime({key,start:startWrite,onData:v=>bValues.push(v)});
 transports[0].data('old');
 setSharedRealtimeSuspendedWhere(same,true);
 assert.equal(active,0);assert.equal(stopsDuringWrite,1);assert.equal(transports[0].isCurrent(),false);
 transports[0].data('late-old');transports[0].error(denial);
 const late=subscribeSharedRealtime({key,start:startWrite,onData:v=>lateValues.push(v),suspended:true});
 assert.deepEqual(lateValues,[]);assert.equal(startsDuringWrite,1);
 setSharedRealtimeSuspendedWhere(same,true);
 setSharedRealtimeSuspendedWhere(same,false);setSharedRealtimeSuspendedWhere(same,false);
 assert.equal(active,1);assert.equal(peak,1);assert.equal(startsDuringWrite,2);
 transports[0].data('after-resume-old');transports[1].data('fresh');
 assert.deepEqual(aValues,['old','fresh']);assert.deepEqual(bValues,['old','fresh']);assert.deepEqual(lateValues,['fresh']);
 a();b();late();assert.equal(active,0);assert.equal(stopsDuringWrite,2);

 // First subscriber arrives during a write. No physical start until resume.
 let freshStarts=0;
 const initial=subscribeSharedRealtime({key:'initial-paused',suspended:true,start:()=>{freshStarts++;return()=>{};},onData:()=>{}});
 assert.equal(freshStarts,0);setSharedRealtimeSuspendedWhere(k=>k==='initial-paused',false);assert.equal(freshStarts,1);initial();

 // Permission-denied entries are never restarted by a member write fence.
 let terminalStarts=0,denyNow;
 const term=subscribeSharedRealtime({key:'denied-write',start:(_,error)=>{terminalStarts++;denyNow=error;return()=>{};},onData:()=>{}});
 denyNow(denial);setSharedRealtimeSuspendedWhere(k=>k==='denied-write',true);setSharedRealtimeSuspendedWhere(k=>k==='denied-write',false);
 assert.equal(terminalStarts,1);term();

 // Reentrant resume inside unsubscribe waits for the old transport to finish.
 let reentrantActive=0,reentrantPeak=0,reentrantStarts=0;
 const reentrantKey='reentrant-write',matchReentrant=k=>k===reentrantKey;
 const unsubscribeReentrant=subscribeSharedRealtime({key:reentrantKey,onData:()=>{},start:()=>{
  reentrantStarts++;reentrantActive++;reentrantPeak=Math.max(reentrantPeak,reentrantActive);
  return()=>{if(reentrantStarts===1)setSharedRealtimeSuspendedWhere(matchReentrant,false);reentrantActive--;};
 }});
 setSharedRealtimeSuspendedWhere(matchReentrant,true);
 assert.equal(reentrantStarts,2);assert.equal(reentrantPeak,1);unsubscribeReentrant();assert.equal(reentrantActive,0);

 // Suspend + resume synchronously from the first callback: stop before reopen.
 let syncActive=0,syncPeak=0,syncStarts=0;
 const syncKey='synchronous-write',matchSync=k=>k===syncKey;
 const syncWrite=subscribeSharedRealtime({key:syncKey,start:data=>{
  syncStarts++;syncActive++;syncPeak=Math.max(syncPeak,syncActive);data(syncStarts===1?'first':'fresh');
  return()=>{syncActive--;};
 },onData:v=>{if(v==='first'){setSharedRealtimeSuspendedWhere(matchSync,true);setSharedRealtimeSuspendedWhere(matchSync,false);}}});
 assert.equal(syncStarts,2);assert.equal(syncPeak,1);syncWrite();
 assert.equal(syncActive,0);

 // No restart when all subscribers leave during the write.
 let dormantStarts=0;
 const dormant=subscribeSharedRealtime({key:'dormant',suspended:true,start:()=>{dormantStarts++;return()=>{};},onData:()=>{}});
 dormant();setSharedRealtimeSuspendedWhere(k=>k==='dormant',false);assert.equal(dormantStarts,0);

 // Firestore comment transport errors are terminal even when not authorization errors.
 let commentStarts=0,commentStops=0,commentEmit,commentFail;
 const commentValues=[],commentErrors=[],lateComments=[];
 const commentStart=(data,error)=>{commentStarts++;commentEmit=data;commentFail=error;return()=>commentStops++;};
 const ca=subscribeSharedRealtime({key:'comment-exact',terminalOnError:true,start:commentStart,onData:v=>commentValues.push(v),onError:e=>commentErrors.push(e.message)});
 const cb=subscribeSharedRealtime({key:'comment-exact',terminalOnError:true,start:commentStart,onData:v=>commentValues.push(v),onError:e=>commentErrors.push(e.message)});
 assert.equal(commentStarts,1);commentEmit('server');assert.deepEqual(commentValues,['server','server']);
 commentFail(Error('terminal-network'));assert.equal(commentStops,1);commentEmit('late');
 const cc=subscribeSharedRealtime({key:'comment-exact',terminalOnError:true,start:commentStart,onData:v=>lateComments.push(v),onError:e=>commentErrors.push(e.message)});
 assert.equal(commentStarts,1);assert.deepEqual(lateComments,[]);assert.deepEqual(commentErrors,['terminal-network','terminal-network','terminal-network']);
 ca();cb();cc();assert.equal(commentStops,1);assert.deepEqual(sharedRealtimeRegistryDebug.activeKeys(),[]);
 const freshComment=subscribeSharedRealtime({key:'comment-exact',terminalOnError:true,start:commentStart,onData:()=>{}});
 assert.equal(commentStarts,2);freshComment();assert.equal(commentStops,2);

 // Real calendar adapter with a synthetic SDK transport: exact Home/Planner query shares.
 const fakeEventModule=path.join(out,'src/services/event/eventService.js');
 fs.mkdirSync(path.dirname(fakeEventModule),{recursive:true});
 fs.writeFileSync(fakeEventModule,"exports.eventService={subscribeYearly:(...args)=>exports.transport(...args)}");
 const fakeEvent=require(fakeEventModule);
 let yearlyStarts=0,yearlyStops=0,yearlyEmit;
 fakeEvent.transport=(family,data)=>{yearlyStarts++;yearlyEmit=data;return()=>yearlyStops++;};
 const {subscribeSharedYearlyEvents,yearlyEventRealtimeKey}=require(path.join(out,'src/services/calendar/calendarService.js'));
 const scope1=JSON.stringify(['u','f','epoch','member']),scope2=JSON.stringify(['u','f','epoch2','member']);
 assert.equal(yearlyEventRealtimeKey(scope1,'f','home'),yearlyEventRealtimeKey(scope1,'f','planner'));
 assert.notEqual(yearlyEventRealtimeKey(scope1,'f','home'),yearlyEventRealtimeKey(scope2,'f','planner'));
 assert.notEqual(yearlyEventRealtimeKey(scope1,'f','home'),yearlyEventRealtimeKey(scope1,'other','planner'));
 assert.notEqual(yearlyEventRealtimeKey(null,'f','home'),yearlyEventRealtimeKey(null,'f','planner'));
 const yrA=[],yrB=[];
 const ya=subscribeSharedYearlyEvents('f',scope1,'home','home',{onData:v=>yrA.push(v),onError:()=>{},keepAliveMs:0});
 const yb=subscribeSharedYearlyEvents('f',scope1,'planner','planner',{onData:v=>yrB.push(v),onError:()=>{},keepAliveMs:0});
 assert.equal(yearlyStarts,1);yearlyEmit(['repeat']);assert.deepEqual(yrA,[['repeat']]);assert.deepEqual(yrB,yrA);
 ya();assert.equal(yearlyStops,0);yb();assert.equal(yearlyStops,1);
 const {readListenerSnapshot}=require(path.join(out,'src/services/realtime/sharedRealtimeRegistry.js'));
 sharedRealtimeRegistryDebug.clearForTests();
 const leave=subscribeSharedRealtime({key:'private-key',start:()=>()=>{},onData:()=>{},keepAliveMs:1200});
 assert.deepStrictEqual(readListenerSnapshot(),{active:1,subscribers:1,idle:0,suspended:0});
 leave();assert.deepStrictEqual(readListenerSnapshot(),{active:1,subscribers:0,idle:1,suspended:0});
 sharedRealtimeRegistryDebug.clearForTests();
 assert.deepStrictEqual(readListenerSnapshot(),{active:0,subscribers:0,idle:0,suspended:0});
{
 const registry={subscribeSharedRealtime};
 const auth={currentUser:{uid:'u'}}, received=[], errors=[], streams=[];
 const source=fs.readFileSync(path.join(root, 'src/services/performance/moduleWatch.ts'),'utf8');
 const adapter={};
 const js=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020});
 new Function('exports','require',js)(adapter,id=>id.includes('firebase')?{webFirebase:()=>({auth}),getAuth:()=>auth}:registry);
 const attach=(flag,uid='u')=>adapter.watchModule('family','kitchen-preferences',[uid,flag],
   v=>received.push(v),err=>errors.push(err.code),(next,fail)=>{
     const stream={next,fail,stops:0}; streams.push(stream); return ()=>stream.stops++;
   },uid);
 const a=attach(true), b=attach(true), c=attach(false);
 assert.equal(streams.length,2);
 streams[0].next(1); a(); a(); streams[0].next(2);
 assert.deepEqual(received,[1,1,2]); assert.equal(streams[0].stops,0);
 b(); c(); streams[0].next(3);
 assert.deepEqual(streams.map(s=>s.stops),[1,1]);
 const d=attach(true);assert.equal(streams.length,3);
 auth.currentUser.uid='other';streams[2].next(4);attach(true)();
 assert.deepEqual(received,[1,1,2]);assert.deepEqual(errors,['unauthenticated']);
 d();assert.equal(streams[2].stops,1);
 auth.currentUser.uid='u';
 const service={},channels=[];
 let failSecond=false;
 const sdk={getFirestore:()=>null,collection:(_,name)=>name,query:name=>name,orderBy:()=>{},where:()=>{},limit:()=>{},
   onSnapshot(name,next){
     if(failSecond&&name==='assets')throw Error('setup failed');
     const entry={name,next,closed:0};channels.push(entry);return ()=>entry.closed++;
   }};
 const albumSource=fs.readFileSync(path.join(root,'src/services/familyGraph/familyPersonContentService.ts'),'utf8');
 new Function('exports','require',ts.transpile(albumSource,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}))(service,id=>{
   if(id.endsWith('/moduleWatch'))return adapter;
   if(id.endsWith('/firestorePaths'))return {FIRESTORE_PATHS:{familyPersonAlbum:()=> 'refs',mediaAssets:()=> 'assets'}};
   return sdk;
 });
 const watch=service.familyPersonContentService.watchAlbum;
 let calls=0;
 const first=watch('family','p',()=>calls++),second=watch('family','p',()=>calls++);
 assert.deepEqual(channels.map(x=>x.name),['refs','assets']);
 channels[0].next({docs:[]});assert.equal(calls,2);
 first();channels[1].next({docs:[]});assert.equal(calls,3);
 second();channels[0].next({docs:[]});assert.equal(calls,3);
 assert.deepEqual(channels.map(x=>x.closed),[1,1]);
 failSecond=true;
 let failure=null;
 watch('family','q',()=>{},e=>failure=e.message)();
 assert.equal(failure,'setup failed');assert.equal(channels[2].closed,1);
}
 fs.rmSync(out,{recursive:true,force:true});
console.log('Shared realtime registry runtime tests: PASS');
