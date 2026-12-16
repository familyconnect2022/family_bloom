'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const source=fs.readFileSync(path.resolve(__dirname,'../../../src/services/bootstrap/familyHomeWarmCache.ts'),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function setup(){
 let now=Date.now();const clock={now:()=>now};
 const store=new Map(),timers=new Map();let seq=0,reads=0,readGate=null,writeGate=null;
 const storage={multiGet:async keys=>{reads++;const snapshot=keys.map(k=>[k,store.get(k)??null]);if(readGate)await readGate.promise;return snapshot;},getItem:async k=>store.get(k)??null,setItem:async(k,v)=>{if(writeGate)await writeGate.promise;store.set(k,v);},removeItem:async k=>store.delete(k),getAllKeys:async()=>[...store.keys()],multiRemove:async keys=>{keys.forEach(k=>store.delete(k));}};
 const module={exports:{}};vm.runInNewContext(compiled,{module,exports:module.exports,require:id=>id.includes('cachePolicy')?require('../../../src/services/performance/cachePolicy.cjs'):storage,Date:clock,Map,Promise,JSON,Number,Array,setTimeout:fn=>{const id=++seq;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)});
 const key='family-bloom:feature-cache:v2:u:f:members';
 const seed=(value,at=now)=>store.set(key,JSON.stringify({version:2,uid:'u',familyId:'f',updatedAt:at,data:{members:[value]}}));
 return {cache:module.exports.familyHomeWarmCache,store,key,seed,advance:ms=>{now+=ms;},reads:()=>reads,pauseRead:()=>readGate=deferred(),pauseWrite:()=>writeGate=deferred(),flush:()=>{for(const fn of [...timers.values()])fn();timers.clear();}};
}
test('concurrent local reads share one operation; late disk snapshot does not overwrite live data',async()=>{
 const x=setup();x.seed('old');const gate=x.pauseRead();
 const a=x.cache.read('u','f'),b=x.cache.read('u','f');assert.equal(a,b);await Promise.resolve();assert.equal(x.reads(),1);
 x.cache.update('u','f',{members:['live']});gate.resolve();
 assert.equal((await a).members[0],'live');assert.equal((await b).members[0],'live');assert.equal(x.cache.peek('u','f').members[0],'live');
});
test('logout detaches a pending read and blocks resurrection',async()=>{
 const x=setup();x.seed('old');const gate=x.pauseRead();const read=x.cache.read('u','f');await Promise.resolve();await x.cache.clearUser('u');gate.resolve();
 assert.equal(await read,null);assert.equal(x.cache.peek('u','f'),null);assert.equal(x.store.has(x.key),false);
});
test('logout waits for already-started persistence and removes its data',async()=>{
 const x=setup();const gate=x.pauseWrite();x.cache.update('u','f',{members:['live']});x.flush();await Promise.resolve();
 const clear=x.cache.clearUser('u');assert.equal(await x.cache.read('u','f'),null);gate.resolve();await clear;assert.equal(x.store.has(x.key),false);assert.equal(x.cache.peek('u','f'),null);
});
test('future-dated disk cache cannot be treated as valid',async()=>{
 const x=setup();x.seed('future',Date.now()+60000);const result=await x.cache.read('u','f');assert.equal(result.members.length,0);
});

test('denial clears member projection and fences a pending disk read',async()=>{
 const x=setup();x.seed('private');const gate=x.pauseRead();const old=x.cache.read('u','f');await Promise.resolve();
 const updates=[];const stop=x.cache.subscribeMembers('u','f',items=>updates.push(items.length));
 x.cache.invalidateMembers('u','f');gate.resolve();assert.equal(await old,null);
 const after=await x.cache.read('u','f');assert.equal(after.members.length,0);
 x.cache.update('u','f',{members:['verified']});assert.equal(x.cache.peek('u','f').members[0],'verified');
 assert.deepEqual(updates,[0,1]);stop();
});

test('updating events does not refresh the retention age of members or moments',()=>{
 const x=setup();const day=86400000;
 x.cache.update('u','f',{members:['old-member'],moments:['old-moment']});
 x.advance(13*day);x.cache.update('u','f',{upcomingEvents:['new-event']});
 x.advance(2*day);
 const v=x.cache.peek('u','f');
 assert.equal(v.members.length,0);assert.equal(v.moments.length,0);
 assert.equal(v.upcomingEvents[0],'new-event');
 assert.equal(v.featureUpdatedAt.members,null);assert.notEqual(v.featureUpdatedAt.events,null);
});

test('partial RAM updates do not discard independent disk feature data',async()=>{
 const x=setup();x.seed('disk-member');
 const gate=x.pauseRead();const pending=x.cache.read('u','f');await Promise.resolve();
 x.cache.update('u','f',{moments:['live-moment']});gate.resolve();
 const merged=await pending;
 assert.equal(merged.members[0],'disk-member');assert.equal(merged.moments[0],'live-moment');
 assert.equal(x.cache.peek('u','f').diskHydrated,true);
});
test('partial RAM record can still hydrate other feature data on demand',async()=>{
 const x=setup();x.seed('disk-member');x.cache.update('u','f',{moments:['live-moment']});
 const result=await x.cache.read('u','f');
 assert.equal(result.members[0],'disk-member');assert.equal(result.moments[0],'live-moment');
 assert.equal(x.reads(),1);await x.cache.read('u','f');assert.equal(x.reads(),1);
});

test('shared member cache notifies all local consumers and propagates invalidation',()=>{
 const x=setup(),a=[],b=[];
 const stopA=x.cache.subscribeMembers('u','f',rows=>a.push(rows.join(',')));
 const stopB=x.cache.subscribeMembers('u','f',rows=>b.push(rows.join(',')));
 x.cache.update('u','f',{members:['first']});
 stopA();x.cache.update('u','f',{members:['second']});
 x.cache.invalidateMembers('u','f');stopB();
 assert.deepEqual(a,['first']);assert.deepEqual(b,['first','second','']);
});

test('overlapping member mutations fence disk and confirmed-cache writes, preserving other feature slices',async()=>{
 const x=setup();x.seed('old');const stale=x.pauseRead(),old=x.cache.read('u','f');await Promise.resolve();
 x.cache.update('u','other',{members:['other']});
 const states=[],a=deferred(),b=deferred(),enteredA=deferred(),enteredB=deferred();
 const onState=(fid,paused)=>states.push([fid,paused]);
 const first=x.cache.withMemberMutation('u',['f','f'],async()=>{enteredA.resolve();await a.promise;},onState);
 const second=x.cache.withMemberMutation('u',['f'],async()=>{enteredB.resolve();await b.promise;throw Error('lost ACK');},onState);
 assert.equal(x.cache.isMemberMutationActive('u','f'),true);stale.resolve();assert.equal(await old,null);
 await Promise.all([enteredA.promise,enteredB.promise]);
 assert.equal(JSON.parse(x.store.get(x.key)).updatedAt,0);
 x.cache.update('u','f',{members:['late'],moments:['moment']});
 assert.equal(x.cache.peek('u','f').members.length,0);assert.equal(x.cache.peek('u','f').moments[0],'moment');
 assert.equal(x.cache.peek('u','other').members[0],'other');
 a.resolve();await first;assert.deepEqual(states,[['f',true]]);
 x.cache.update('u','f',{members:['still-late']});assert.equal(x.cache.peek('u','f').members.length,0);
 b.resolve();await assert.rejects(second,/lost ACK/);
 assert.deepEqual(states,[['f',true],['f',false]]);
 assert.equal(x.cache.isMemberMutationActive('u','f'),false);
 x.cache.update('u','f',{members:['fresh']});assert.equal(x.cache.peek('u','f').members[0],'fresh');
});
test('logout during pending cache invalidation prevents the remote mutation and old resume',async()=>{
 const x=setup(),blocked=x.pauseWrite(),states=[];let wrote=false;
 const pending=x.cache.withMemberMutation('u',['f'],async()=>{wrote=true;},(fid,paused)=>states.push([fid,paused]));
 await Promise.resolve();
 const clearing=x.cache.clearUser('u');blocked.resolve();await clearing;
 await assert.rejects(pending,/MEMBER_SCOPE_CHANGED/);
 assert.equal(wrote,false);assert.deepEqual(states,[['f',true]]);
 assert.equal(x.store.has(x.key),false);assert.equal(x.cache.isMemberMutationActive('u','f'),false);
});
test('late old-session mutation settlement cannot resume a replacement write fence',async()=>{
 const x=setup(),old=deferred(),newer=deferred(),enteredOld=deferred(),enteredNew=deferred(),oldStates=[],newStates=[];
 const a=x.cache.withMemberMutation('u',['f'],async()=>{enteredOld.resolve();await old.promise;},(_,p)=>oldStates.push(p));
 await enteredOld.promise;await x.cache.clearUser('u');
 const b=x.cache.withMemberMutation('u',['f'],async()=>{enteredNew.resolve();await newer.promise;},(_,p)=>newStates.push(p));
 await enteredNew.promise;old.resolve();await a;
 assert.deepEqual(oldStates,[true]);assert.deepEqual(newStates,[true]);
 assert.equal(x.cache.isMemberMutationActive('u','f'),true);
 newer.resolve();await b;assert.deepEqual(newStates,[true,false]);
});
test('Android member mutation integration wires profile and join approval through the scoped owner',()=>{
 const read=p=>fs.readFileSync(path.resolve(__dirname,'../../..',p),'utf8');
 assert.match(read('src/services/profile/profileService.ts'),/withMemberDirectoryMutation\(uid,memberships\.docs\.map/);
 assert.match(read('src/services/family/familyJoinService.ts'),/withMemberDirectoryMutation\(adminUid,\[familyId\]/);
 assert.equal((read('src/hooks/family/useFamilyMembers.ts').match(/suspended:familyHomeWarmCache\.isMemberMutationActive/g)||[]).length,2);
 assert.match(read('src/services/family/memberDirectoryMutation.ts'),/scope\[0\]===uid&&scope\[1\]===familyId/);
});
test('actual cache and registry adapter share one listener and reload only the affected family',async()=>{
 const x=setup();
 const compile=p=>ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../../..',p),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
 const load=(p,require)=>{const module={exports:{}};vm.runInNewContext(compile(p),{module,exports:module.exports,require,Date,console,Map,Promise,JSON,Number,Array,setTimeout,clearTimeout});return module.exports;};
 const registry=load('src/services/realtime/sharedRealtimeRegistry.ts',id=>id.includes('metroLogging')?{metroTestLogsEnabled:false}:id.includes('dataInspector')?{mark:()=>{}}:require('../../../src/services/performance/'+id.split('/').pop()));
 let currentUid='u';
 const adapter=load('src/services/family/memberDirectoryMutation.ts',id=>id.includes('firebase/auth')?{getAuth:()=>({currentUser:{uid:currentUid}})}:id.includes('familyHomeWarmCache')?{familyHomeWarmCache:x.cache}:registry);
 const key=(uid,fid)=>'family.members:'+JSON.stringify([uid,fid,'S','member']);
 let active=0,peak=0,otherStarts=0;const transports=[],seen=[],lateSeen=[];
 const start=(data,error,isCurrent)=>{active++;peak=Math.max(peak,active);transports.push(v=>{if(isCurrent()){x.cache.update('u','f',{members:[v]});data([v]);}});return()=>{active--;};};
 const stop=registry.subscribeSharedRealtime({key:key('u','f'),start,onData:v=>seen.push(v[0])});
 const other=registry.subscribeSharedRealtime({key:key('u','other'),start:()=>{otherStarts++;return()=>{};},onData:()=>{}});
 const foreign=registry.subscribeSharedRealtime({key:key('other','f'),start:()=>{otherStarts++;return()=>{};},onData:()=>{}});
 transports[0]('old');
 const gate=deferred(),entered=deferred();
 const mutation=adapter.withMemberDirectoryMutation('u',['f'],async()=>{entered.resolve();return gate.promise;});
 await entered.promise;assert.equal(active,0);
 transports[0]('late');assert.equal(x.cache.peek('u','f').members.length,0);
 const stopLate=registry.subscribeSharedRealtime({key:key('u','f'),start,suspended:x.cache.isMemberMutationActive('u','f'),onData:v=>lateSeen.push(v[0])});
 assert.deepEqual(lateSeen,[]);
 gate.resolve();await mutation;assert.equal(active,1);assert.equal(peak,1);assert.equal(otherStarts,2);
 transports[0]('obsolete');transports[1]('fresh');
 assert.deepEqual(seen,['old','fresh']);assert.deepEqual(lateSeen,['fresh']);
 assert.equal(x.cache.peek('u','f').members[0],'fresh');
 currentUid='other';await assert.rejects(adapter.withMemberDirectoryMutation('u',['f'],async()=>{throw Error('must not run');}),/MEMBER_SCOPE_CHANGED/);
 stop();stopLate();other();foreign();assert.equal(active,0);
});
