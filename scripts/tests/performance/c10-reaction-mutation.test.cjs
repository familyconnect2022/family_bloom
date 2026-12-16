'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {reactionPlan}=require('../../../src/services/moments/reactionMutation.cjs');
const empty=()=>({like:0,love:0,haha:0,wow:0,sad:0,celebrate:0});
test('first reaction applies once and repeated desired state is a no-op',()=>{
 const original=empty(),first=reactionPlan(original,null,'like');
 assert.equal(first.changed,true);assert.equal(first.counts.like,1);assert.equal(original.like,0);
 const retry=reactionPlan(first.counts,'like','like');
 assert.equal(retry.changed,false);assert.equal(retry.counts,first.counts);
});
test('switch and removal preserve other users counts and are idempotent',()=>{
 const base={...empty(),like:4,love:2,haha:3};
 const change=reactionPlan(base,'like','love');
 assert.deepEqual(change.counts,{...base,like:3,love:3});
 const removed=reactionPlan(change.counts,'love',null);
 assert.deepEqual(removed.counts,{...base,like:3,love:2});
 assert.equal(reactionPlan(removed.counts,null,null).counts,removed.counts);
});
test('counts stay nonnegative, invalid desired state is rejected',()=>{
 assert.equal(reactionPlan(empty(),'like',null).counts.like,0);
 assert.throws(()=>reactionPlan(empty(),null,'unknown'),/INVALID_REACTION/);
 assert.throws(()=>reactionPlan(empty(),null,'__proto__'),/INVALID_REACTION/);
});


test('Android uses same desired state projection in service and UI',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const root=path.resolve(__dirname,'../../..');
 const svc=fs.readFileSync(path.join(root,'src/services/moments/momentsService.ts'),'utf8');
 const card=fs.readFileSync(path.join(root,'src/components/moments/MomentCard.tsx'),'utf8');
 const write=svc.slice(svc.indexOf('  async setReaction('),svc.indexOf('  /** Backward-compatible toggle API'));
 assert.ok(write.includes('runTransaction(db')&&write.includes('reactionPlan(post.reactionCounts,old?.reaction??null,reaction)'));
 assert.ok(write.includes('if (!plan.changed) return')&&write.includes('tx.update(postRef, { reactionCounts: counts'));
 assert.ok(card.includes('reactionPlan({')&&card.includes('momentsService.setReaction(familyId, post.id, currentUid, desired)'));
});

function setupQueue(read=async()=>null){
 const ts=require('typescript'),fs=require('node:fs');
 const src=fs.readFileSync(require.resolve('../../../src/components/moments/MomentCard.tsx'),'utf8');
 const body=src.slice(src.indexOf('type ReactionState ='),src.indexOf('const reactionQueues ='));
 let run,view,idles=0;
 const writes=[];
 const create=new Function('reactionPlan','setTimeout','clearTimeout',
   ts.transpile(body,{target:ts.ScriptTarget.ES2022})+'\nreturn createReactionQueue')(
   reactionPlan,fn=>{run=fn;return 1},()=>{run=null});
 const queue=create({...empty(),love:2},()=>idles++);
 const subscribe=()=>queue.subscribe({show:v=>{view=v},read,
   write:kind=>new Promise((resolve,reject)=>writes.push({kind,resolve,reject}))});
 return {queue,subscribe,stop:subscribe(),writes,start:()=>run(),view:()=>view,idles:()=>idles};
}
test('late personal read reprojects the first tap and restores the previous reaction on failure',async()=>{
 const q=setupQueue(async()=>'love');
 const loading=q.queue.hydrate();
 q.queue.tap('like');
 assert.equal(q.view().reaction,'like');
 await loading;
 assert.deepEqual(q.view().reactionCounts,{...empty(),like:1,love:1});
 const done=q.start();
 q.writes[0].reject(Error('offline'));
 await done;
 assert.deepEqual(q.view(),{reaction:'love',reactionCounts:{...empty(),love:2}});
});
test('one writer survives remount, coalesces taps and rolls back to latest acknowledgement',async()=>{
 const q=setupQueue();
 q.queue.tap('like');
 const done=q.start();
 q.stop();
 const detach=q.subscribe();
 q.queue.tap('sad');q.queue.tap('wow');
 assert.equal(q.view().reaction,'wow');
 assert.equal(q.writes.length,1);
 q.writes[0].resolve({reaction:'like',reactionCounts:{...empty(),like:4,love:2}});
 await Promise.resolve();
 assert.deepEqual(q.writes.map(x=>x.kind),['like','wow']);
 assert.deepEqual(q.view().reactionCounts,{...empty(),like:3,love:2,wow:1});
 q.writes[1].reject(Error('denied'));
 await done;
 assert.equal(q.view().reaction,'like');
 assert.equal(q.view().reactionCounts.like,4);
 detach();
 assert.equal(q.idles(),1);
});
test('leaving flushes only the last selection, including removal',async()=>{
 const q=setupQueue();
 q.queue.tap('love');q.queue.tap('love');
 q.stop();
 assert.deepEqual(q.writes.map(x=>x.kind),[null]);
 q.writes[0].resolve({reaction:null,reactionCounts:empty()});
 await Promise.resolve();
 assert.equal(q.idles(),1);
});
test('a stale read cannot overwrite a successful write',async()=>{
 let finish;
 const q=setupQueue(()=>new Promise(resolve=>{finish=resolve}));
 const loading=q.queue.hydrate();
 q.queue.tap('wow');
 const done=q.start();
 q.writes[0].resolve({reaction:'wow',reactionCounts:{...empty(),wow:1}});
 await done;
 finish('love');await loading;
 assert.equal(q.view().reaction,'wow');
});
