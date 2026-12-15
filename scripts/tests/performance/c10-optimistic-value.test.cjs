'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createOptimisticValue}=require('../../../src/services/performance/optimisticValue.cjs');
const equal=(a,b)=>a.length===b.length&&a.every(v=>b.includes(v));
test('requires confirmed base and projects immediately before ACK',()=>{
 const c=createOptimisticValue(['normal'],equal);
 assert.equal(c.edit(['vegetarian']),false);assert.equal(c.begin(),null);
 c.receive(['normal']);c.edit(['vegetarian']);const op=c.begin();
 assert.deepEqual(c.snapshot().value,['vegetarian']);assert.deepEqual(c.snapshot().base,['normal']);
 assert.equal(c.begin(),null);assert.equal(c.edit(['lowerSugar']),false);
 const displayed=c.snapshot().value;c.receive(['vegetarian']);assert.equal(c.snapshot().value,displayed);
 assert.equal(c.ack(op),true);assert.equal(c.snapshot().value,displayed);assert.equal(c.snapshot().pending,null);
});
test('rejection rolls back to the latest confirmed value, not a stale capture',()=>{
 const c=createOptimisticValue(['normal'],equal);c.receive(['normal']);c.edit(['vegetarian']);const op=c.begin();
 c.receive(['lowerSugar']);assert.deepEqual(c.snapshot().value,['vegetarian']);
 assert.equal(c.fail(op),true);assert.deepEqual(c.snapshot().value,['lowerSugar']);assert.equal(c.snapshot().pending,null);
});
test('same-valued confirmed snapshots preserve references and unsaved edits',()=>{
 const c=createOptimisticValue(['normal'],equal);c.receive(['normal']);c.edit(['vegetarian']);
 const before=c.snapshot();c.receive(['normal']);assert.equal(c.snapshot(),before);
 c.receive(['lowerSugar']);assert.deepEqual(c.snapshot().value,['vegetarian']);
});
test('reset rejects late completion even if the same identity starts a new operation',()=>{
 const c=createOptimisticValue(['normal'],equal);c.receive(['normal']);c.edit(['vegetarian']);const old=c.begin();
 c.reset();c.receive(['normal']);c.edit(['lowerSugar']);const next=c.begin();
 assert.equal(c.ack(old),false);assert.equal(c.fail(old),false);assert.equal(c.snapshot().pending,next);
 assert.equal(c.ack(next),true);assert.deepEqual(c.snapshot().base,['lowerSugar']);
});
test('authoritative change observed during the write is retained on ACK',()=>{
 const c=createOptimisticValue(['normal'],equal);c.receive(['normal']);c.edit(['vegetarian']);const op=c.begin();
 c.receive(['lowerSugar']);assert.equal(c.ack(op),true);assert.deepEqual(c.snapshot().value,['lowerSugar']);
});
