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

test('Android comment UI preserves immediate projection, durable staging and stable retry ID',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const root=path.resolve(__dirname,'../../..');
 const ui=fs.readFileSync(path.join(root,'src/components/moments/MomentCard.tsx'),'utf8');
 const core=fs.readFileSync(path.join(root,'src/services/performance/commentOutbox.cjs'),'utf8');
 const repo=fs.readFileSync(path.join(root,'src/services/moments/momentsService.ts'),'utf8');
 const add=ui.slice(ui.indexOf('  const sendComment = () => {'),ui.indexOf('  const retryComment ='));
 const optimistic=add.indexOf('setPendingComments((current) => [...current, optimistic])');
 const send=add.indexOf('void submitOptimisticComment(optimistic,true)');
 assert.ok(optimistic>=0&&send>optimistic,'projection must precede dispatch');
 const stage=core.indexOf('await outbox.stage(intent);'),dispatch=core.indexOf('await send();');
 assert.ok(stage>=0&&dispatch>stage,'durable stage must precede remote call');
 assert.ok(ui.includes('await dispatchCommentIntent(outbox,intent,()=>momentsService.addCommentWithId('));
 const retry=ui.slice(ui.indexOf('  const retryComment ='),ui.indexOf('  const loadReactionPage'));
 assert.ok(retry.includes('void submitOptimisticComment(sending)')&&!retry.includes('reserveCommentId'),'retry reuses ID');
 assert.ok(repo.includes('assertCommentReplay(existingComment.data(),author.uid,clean);return;'));
 assert.ok(ui.includes('const merged = [...pendingComments, ...olderComments, ...comments]'),'server projection must win by ID');
 assert.ok(ui.includes('comments.some(entry=>entry.id===item.id)||olderComments.some(entry=>entry.id===item.id)?undefined:pendingComments.find'),'confirmed row must not display retry status');
});

test('confirmed listener reconciles exact author, post, ID and content without resending',async()=>{
 const x=setup(),a=x.open();await a.stage(intent(1));await a.stage(intent(2));
 const row={id:intent(1).id,postId:'p',authorUid:'u',text:'hello'};
 assert.deepEqual(await a.reconcileConfirmed([{...row,authorUid:'v'},{...row,postId:'q'},{...row,text:'different'}]),[]);
 assert.equal((await a.restore()).length,2);
 assert.deepEqual(await a.reconcileConfirmed([row]),[row.id]);
 assert.deepEqual(await a.restore(),[intent(2)]);
 assert.deepEqual(await a.reconcileConfirmed([row]),[]);
});

test('C14 local queue orders writes, survives failure and releases independent scopes',async()=>{
 const {createKeyedSerial}=require('../../../src/services/performance/keyedSerial.cjs');
 const serial=createKeyedSerial(),seen=[];let release;
 const a=serial('a',()=>new Promise(r=>{release=r}));
 const b=serial('a',()=>{seen.push('failed');throw Error('IO')});
 const c=serial('a',()=>seen.push('last'));
 await serial('b',()=>seen.push('other'));
 assert.deepEqual(seen,['other']);release(1);
 assert.equal(await a,1);await assert.rejects(b,/IO/);await c;
 assert.deepEqual(seen,['other','failed','last']);
 await assert.rejects(serial('',()=>{}),/INVALID_LOCAL_OPERATION/);
});
test('C14 explicit refresh invalidates only the matching display query',async()=>{
 const x=require('../../../src/services/familyGraph/personReadScope.cjs').createPersonReadScope();
 x.setScope('u','f','session');let finish;
 const read=(key,fn)=>x.read('u','f',key,fn,{reuse:true});
 await read('directory',async()=>1);await read('other',async()=>4);
 await x.read('u','f','directory',async()=>2,{forceServer:true});
 assert.equal(await read('directory',async()=>3),3);
 assert.equal(await read('other',async()=>5),4);
 const old=read('late',()=>new Promise(r=>{finish=r}));
 await x.read('u','f','late',async()=>6,{forceServer:true});
 finish(0);await assert.rejects(old,/GRAPH_DATA_CHANGED/);
});
test('C14 expired MRU never displaces a fresh media entry under pressure',()=>{
 const {createBoundedMemoryStore}=require('../../../src/media/scopedMemoryCache.cjs');
 const s=createBoundedMemoryStore({maxEntries:2,maxBytes:4,ttlMs:10});
 s.put('old',1,2,0);s.put('fresh',2,2,5);s.get('old',9);s.put('new',3,2,10);
 assert.equal(s.get('fresh',10).value,2);assert.equal(s.get('old',10),undefined);
 assert.deepEqual(s.stats(),{entries:2,bytes:4});
});
