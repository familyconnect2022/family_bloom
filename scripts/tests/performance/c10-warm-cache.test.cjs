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
