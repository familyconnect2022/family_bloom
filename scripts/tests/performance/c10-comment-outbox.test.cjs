'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCommentOutbox}=require('../../../src/services/performance/commentOutbox.cjs');
const scope={uid:'u',familyId:'f',postId:'p'};
const intent=(n=1,text='hello')=>({id:'comment_id_'+String(n).padStart(3,'0'),text,createdAt:100});
function setup(){
 const map=new Map();let tail=Promise.resolve(),fail=false;
 const store={read:async key=>map.get(key)??null,update:(key,change)=>{
  const next=tail.then(()=>{if(fail)throw Error('DISK');const old=map.get(key)??null;const value=change(old);if(value===null)map.delete(key);else map.set(key,value);});
  tail=next.catch(()=>{});return next;
 }};
 return {map,store,fail:()=>{fail=true;},open:(s=scope)=>createCommentOutbox(store,s)};
}
test('restart restores same reserved ID without sending or duplicating',async()=>{
 const x=setup(),a=x.open();await a.stage(intent());await a.stage(intent());
 assert.deepEqual(await x.open().restore(),[intent()]);assert.equal(await a.settle(intent()),true);assert.deepEqual(await x.open().restore(),[]);
});
test('scopes isolate accounts, houses and posts',async()=>{
 const x=setup();await x.open().stage(intent());
 for(const s of [{...scope,uid:'v'},{...scope,familyId:'g'},{...scope,postId:'q'}])assert.deepEqual(await x.open(s).restore(),[]);
});
test('same ID with different content cannot overwrite or clear an intent',async()=>{
 const x=setup(),a=x.open();await a.stage(intent());
 await assert.rejects(a.stage(intent(1,'different')),/OUTBOX_ID_CONFLICT/);
 await assert.rejects(a.settle(intent(1,'different')),/OUTBOX_ID_CONFLICT/);
 assert.deepEqual(await a.restore(),[intent()]);
});
test('atomic concurrent staging preserves all distinct operations',async()=>{
 const x=setup();await Promise.all(Array.from({length:20},(_,i)=>x.open().stage(intent(i))));
 assert.equal((await x.open().restore()).length,20);
});
test('capacity and disk errors never silently evict pending operations',async()=>{
 const x=setup(),a=x.open();for(let i=0;i<32;i++)await a.stage(intent(i));
 await assert.rejects(a.stage(intent(32)),/OUTBOX_FULL/);assert.equal((await a.restore()).length,32);
 x.fail();await assert.rejects(a.settle(intent()),/DISK/);assert.equal((await a.restore()).length,32);
});
test('invalid stored payload fails closed instead of overwriting it',async()=>{
 const x=setup(),a=x.open();await a.stage(intent());const key=[...x.map.keys()][0];x.map.set(key,{schema:1,scope:'wrong',rows:[]});
 await assert.rejects(a.restore(),/OUTBOX_INVALID/);await assert.rejects(a.stage(intent(2)),/OUTBOX_INVALID/);
 assert.equal(x.map.get(key).scope,'wrong');
});

test('delivery stages before sending; scope loss defers without dispatch',async()=>{
 const x=setup(),a=x.open(),{dispatchCommentIntent}=require('../../../src/services/performance/commentOutbox.cjs');
 let calls=0;const send=async()=>{calls++;assert.deepEqual(await a.restore(),[intent()]);};
 assert.equal((await dispatchCommentIntent(a,intent(),send,()=>false)).status,'deferred');
 assert.equal(calls,0);assert.equal((await dispatchCommentIntent(a,intent(),send,()=>true)).status,'acked');assert.equal(calls,1);assert.deepEqual(await a.restore(),[]);
});
test('network failure retains intent; cleanup failure does not turn ACK into rejection',async()=>{
 const x=setup(),a=x.open(),{dispatchCommentIntent}=require('../../../src/services/performance/commentOutbox.cjs');
 await assert.rejects(dispatchCommentIntent(a,intent(),async()=>{throw Error('network');},()=>true),/network/);
 assert.deepEqual(await a.restore(),[intent()]);
 const ack=await dispatchCommentIntent(a,intent(),async()=>{x.fail();},()=>true);
 assert.deepEqual(ack,{status:'acked',cleanupPending:true});assert.deepEqual(await a.restore(),[intent()]);
});
