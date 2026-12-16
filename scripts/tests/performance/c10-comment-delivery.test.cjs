'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assertCommentReplay,isDefiniteCommentFailure,acquireCommentFlight,commentQueryParameters,commentSnapshot,deliverCommentSnapshot}=require('../../../src/services/performance/commentDelivery.cjs');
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

test('identical comment query parameters share only exact bounds, metadata mode and authorization scope',()=>{
 const key=(...args)=>JSON.stringify(commentQueryParameters(...args));
 const base=key('post',12,true,'role-A');
 assert.equal(base,key('post',12,true,'role-A'));
 for(const different of [key('other',12,true,'role-A'),key('post',13,true,'role-A'),key('post',12,false,'role-A'),key('post',12,true,'role-B')])assert.notEqual(base,different);
});
test('SDK cache, pending writes and incomplete metadata never acknowledge comment outbox',()=>{
 const rows=[{id:'c',text:'synthetic'}],display=[],ack=[];
 const send=metadata=>deliverCommentSnapshot(commentSnapshot(rows,metadata),v=>display.push(v),v=>ack.push(v));
 send({fromCache:true,hasPendingWrites:false});send({fromCache:false,hasPendingWrites:true});send(undefined);send({fromCache:false});
 assert.equal(display.length,4);assert.deepEqual(ack,[]);
 send({fromCache:false,hasPendingWrites:false});
 assert.equal(display.length,5);assert.deepEqual(ack,[rows]);
});
