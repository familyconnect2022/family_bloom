'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assertCommentReplay,isDefiniteCommentFailure,acquireCommentFlight}=require('../../../src/services/performance/commentDelivery.cjs');
test('reserved comment ID accepts only matching author and text',()=>{
 assert.doesNotThrow(()=>assertCommentReplay({authorUid:'u',text:'hello'},'u','hello'));
 assert.throws(()=>assertCommentReplay({authorUid:'other',text:'hello'},'u','hello'),/COMMENT_ID_CONFLICT/);
 assert.throws(()=>assertCommentReplay({authorUid:'u',text:'different'},'u','hello'),/COMMENT_ID_CONFLICT/);
});
test('definite rejection rolls back but unknown outcomes retain the same ID for retry',()=>{
 for(const code of ['AUTH_CHANGED','COMMENT_ID_CONFLICT','COMMENT_EMPTY','COMMENT_ID_INVALID','MOMENT_NOT_FOUND','firestore/permission-denied','unauthenticated'])assert.equal(isDefiniteCommentFailure({code}),true);
 for(const code of ['unavailable','deadline-exceeded','unknown','aborted'])assert.equal(isDefiniteCommentFailure({code}),false);
 assert.equal(isDefiniteCommentFailure(Error('AUTH_CHANGED')),true);
});
test('rapid taps on the same operation cannot dispatch twice',()=>{
 const active=new Set();assert.equal(acquireCommentFlight(active,'a'),true);assert.equal(acquireCommentFlight(active,'a'),false);assert.equal(acquireCommentFlight(active,'b'),true);active.delete('a');assert.equal(acquireCommentFlight(active,'a'),true);
});
