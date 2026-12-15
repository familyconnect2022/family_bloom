const test=require('node:test'),assert=require('node:assert/strict');
const {createPersonReadScope}=require('../../../src/services/familyGraph/personReadScope.cjs');
test('same verified scope joins in-flight reads without retaining settled data',async()=>{
 const x=createPersonReadScope();x.setScope('u','f','A');let calls=0;
 const work=async()=>++calls;const a=x.read('u','f','persons',work),b=x.read('u','f','persons',work);
 assert.equal(a,b);assert.equal(await a,1);assert.equal(await x.read('u','f','persons',work),2);
});
test('scope reset rejects old response even after same identity returns',async()=>{
 const x=createPersonReadScope();x.setScope('u','f','A');let release;
 const old=x.read('u','f','persons',()=>new Promise(r=>release=r));await Promise.resolve();
 x.setScope(null,null,null);x.setScope('u','f','A');release('old');
 await assert.rejects(old,/GRAPH_SCOPE_CHANGED/);
 assert.equal(await x.read('u','f','persons',async()=> 'new'),'new');
});
test('different query keys and unverified requests do not share',async()=>{
 const x=createPersonReadScope();let n=0;const work=async()=>++n;
 const a=x.read('u','f','persons',work),b=x.read('u','f','persons',work);assert.notEqual(a,b);await Promise.all([a,b]);
 x.setScope('u','f','A');const c=x.read('u','f','persons',work),d=x.read('u','f','person:1',work);assert.notEqual(c,d);await Promise.all([c,d]);assert.equal(n,4);
});
