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

const {createPollVoteDelivery}=require('../../../src/services/performance/pollVoteDelivery.cjs');
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const confirmed=choice=>({choice,confirmed:true});
test('poll read bursts share one in-flight read and at most one trailing refresh, stable equal projection',async()=>{
 const views=[],reads=[],store=createPollVoteDelivery(view=>views.push(view));
 const load=id=>{const d=deferred();reads.push({id,...d});return d.promise;};
 store.refresh(['a'],['a'],load);await turn();
 store.refresh(['a'],['a'],load);store.refresh(['a'],['a'],load);store.refresh(['a'],['a'],load);
 assert.equal(reads.length,1);
 reads[0].resolve(confirmed('agree'));await turn();assert.equal(reads.length,2);
 const first=store.snapshot();assert.equal(first.votes.a,'agree');
 reads[1].resolve(confirmed('agree'));await turn();assert.equal(store.snapshot(),first);assert.equal(views.length,1);
});
test('poll mutation preserves prior confirmed choice on rejection, requests reconciliation not a second write',async()=>{
 const reads=[],store=createPollVoteDelivery(()=>{});
 const load=()=>{const d=deferred();reads.push(d);return d.promise;};
 store.refresh(['p'],['p'],load);await turn();reads[0].resolve(confirmed('agree'));await turn();
 const op=store.begin('p','disagree');assert.ok(op);assert.equal(store.snapshot().votes.p,'disagree');
 assert.deepEqual(store.snapshot().busyIds,['p']);assert.equal(store.begin('p','agree'),null);
 assert.equal(store.fail(op,Error('unknown ACK')),true);assert.equal(store.snapshot().votes.p,'agree');assert.equal(store.ack(op),false);
 await turn();assert.equal(reads.length,2);reads[1].resolve(confirmed('disagree'));await turn();
 assert.equal(store.snapshot().votes.p,'disagree');assert.deepEqual(store.snapshot().busyIds,[]);
});
test('pre-write poll read cannot replace pending selection or authoritative ACK',async()=>{
 const reads=[],store=createPollVoteDelivery(()=>{});
 const load=()=>{const d=deferred();reads.push(d);return d.promise;};
 store.refresh(['p'],['p'],load);await turn();reads[0].resolve(confirmed('agree'));await turn();
 store.refresh(['p'],['p'],load);await turn();
 const op=store.begin('p','disagree');store.refresh(['p'],['p'],load);
 assert.equal(store.snapshot().votes.p,'disagree');
 const displayed=store.snapshot().votes;assert.equal(store.ack(op),true);assert.equal(store.snapshot().votes,displayed);
 reads[1].resolve(confirmed('agree'));await turn();assert.equal(store.snapshot().votes.p,'disagree');assert.equal(reads.length,3);
 reads[2].resolve(confirmed('disagree'));await turn();assert.equal(store.snapshot().votes,displayed);
});
test('cache-only poll data never replaces a confirmed base, reset and denial fence old callbacks',async()=>{
 const reads=[],store=createPollVoteDelivery(()=>{});
 const load=()=>{const d=deferred();reads.push(d);return d.promise;};
 store.refresh(['p'],['p'],load);await turn();reads[0].resolve({choice:'agree',confirmed:false});await turn();
 const op=store.begin('p','disagree');assert.equal(store.snapshot().votes.p,'disagree');store.fail(op,Error('unavailable'));
 assert.equal(store.snapshot().votes.p,'agree');await turn();reads[1].resolve(confirmed('disagree'));await turn();
 store.refresh(['p'],['p'],load);await turn();reads[2].resolve({choice:'agree',confirmed:false});await turn();assert.equal(store.snapshot().votes.p,'disagree');
 const next=store.begin('p','agree');store.reset();store.refresh(['p'],['p'],load);await turn();assert.equal(store.ack(next),false);
 reads[3].resolve(confirmed('disagree'));await turn();
 store.refresh(['p'],['p'],load);await turn();reads[4].reject(Object.assign(Error('denied'),{code:'permission-denied'}));await turn();
 assert.equal(store.snapshot().votes.p,undefined);
});
test('poll removal and same-key reset reject detached reads; different keys proceed independently',async()=>{
 const reads=[],store=createPollVoteDelivery(()=>{});
 const load=id=>{const d=deferred();reads.push({id,...d});return d.promise;};
 store.refresh(['a','b'],['a','b'],load);await turn();
 store.refresh(['b'],[],load);reads[0].resolve(confirmed('agree'));reads[1].resolve(confirmed('disagree'));await turn();
 assert.equal(store.snapshot().votes.a,undefined);assert.equal(store.snapshot().votes.b,'disagree');
 store.refresh(['b'],['b'],load);await turn();store.reset();store.refresh(['b'],['b'],load);await turn();
 reads[2].resolve(confirmed('agree'));await turn();assert.equal(store.snapshot().votes.b,undefined);
 reads[3].resolve(confirmed('disagree'));await turn();assert.equal(store.snapshot().votes.b,'disagree');
});
