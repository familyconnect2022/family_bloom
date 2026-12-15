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
