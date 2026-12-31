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
 let run,view,idles=0,now=0,due=0;
 const writes=[];
 const create=new Function('reactionPlan','setTimeout','clearTimeout',
   ts.transpile(body,{target:ts.ScriptTarget.ES2022})+'\nreturn createReactionQueue')(
   reactionPlan,(fn,delay)=>{run=fn;due=now+delay;return 1},()=>{run=null});
 const queue=create({...empty(),love:2},()=>idles++,()=>now);
 const subscribe=()=>queue.subscribe({show:v=>{view=v},read,
   write:kind=>new Promise((resolve,reject)=>writes.push({kind,resolve,reject}))});
 return {queue,subscribe,stop:subscribe(),writes,start:()=>{assert.ok(run);now=due;return run()},advance:time=>{assert.ok(time>=now);now=time;if(run&&due<=now)return run();},due:()=>run?due:null,view:()=>view,idles:()=>idles};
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
 await done;
 assert.deepEqual(q.writes.map(x=>x.kind),['like']);
 const latest=q.start();
 assert.deepEqual(q.writes.map(x=>x.kind),['like','wow']);
 assert.deepEqual(q.view().reactionCounts,{...empty(),like:3,love:2,wow:1});
 q.writes[1].reject(Error('denied'));
 await latest;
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

test('continuous taps cannot postpone first dispatch beyond 500 ms',async()=>{
 const q=setupQueue();
 q.queue.tap('like');
 for(const t of [100,200,300,400,490]){q.advance(t);q.queue.tap('like');}
 assert.equal(q.due(),500);
 assert.equal(q.writes.length,0);
 const pending=q.advance(500);
 assert.equal(q.writes.length,1);
 assert.equal(q.writes[0].kind,null);
 q.writes[0].resolve({reaction:null,reactionCounts:empty()});
 await pending;
 assert.equal(q.writes.length,1);
});
test('taps around a slow ACK share one remaining quiet window instead of two writes',async()=>{
 const q=setupQueue();
 q.queue.tap('like');
 const first=q.start(); // t=180
 q.advance(200);q.queue.tap('sad');
 q.advance(210);q.writes[0].resolve({reaction:'like',reactionCounts:{...empty(),like:1}});
 await first;
 assert.equal(q.writes.length,1);assert.equal(q.due(),380);
 q.advance(250);q.queue.tap('wow');assert.equal(q.due(),430);
 q.advance(429);assert.equal(q.writes.length,1);
 const last=q.advance(430);assert.deepEqual(q.writes.map(w=>w.kind),['like','wow']);
 q.writes[1].resolve({reaction:'wow',reactionCounts:{...empty(),wow:1}});
 await last;assert.equal(q.view().reaction,'wow');
});
test('same desired intent confirmed by exact ACK never dispatches again',async()=>{
 const q=setupQueue();q.queue.tap('love');const first=q.start();
 q.advance(200);q.queue.tap('love');q.queue.tap('love');
 q.writes[0].resolve({reaction:'love',reactionCounts:{...empty(),love:3}});
 await first; assert.equal(q.due(),null);assert.equal(q.writes.length,1);
});
test('reaction write guards native physical transaction across scope changes',async()=>{
 const fs=require('node:fs'),src=fs.readFileSync(require.resolve('../../../src/components/moments/MomentCard.tsx'),'utf8');
 const start=src.indexOf('      async write(desired) {'),end=src.indexOf('      async read()',start);
 const body=src.slice(start,end);
 const flights=new Set();let active=true,release;let calls=0;
 const worker=new Function('authorized','reactionPhysicalFlights','reactionResource','momentsService','familyId','post','currentUid','return ({'+body+'}).write')(()=>active,flights,'synthetic', {setReaction:()=>{calls++;return new Promise(r=>{release=r})}},'f',{id:'p'},'u');
 const first=worker('like');await assert.rejects(worker('wow'),/REACTION_IN_FLIGHT/);assert.equal(calls,1);
 active=false;release({reaction:'like',reactionCounts:empty()});await assert.rejects(first,/AUTH_CHANGED/);assert.equal(flights.size,0);
 await assert.rejects(worker('love'),/AUTH_CHANGED/);assert.equal(calls,1);
});
