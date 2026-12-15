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

test('explicit confirmed display cache expires at ten seconds and forced server reads bypass',async()=>{
 let now=100,calls=0;const x=createPersonReadScope({clock:()=>now});x.setScope('u','f','A');const work=async()=>++calls;
 assert.equal(await x.read('u','f','display-persons',work,{reuse:true}),1);
 assert.equal(await x.read('u','f','display-persons',work,{reuse:true}),1);
 assert.equal(await x.read('u','f','display-persons',work,{forceServer:true}),2);
 now+=10000;assert.equal(await x.read('u','f','display-persons',work,{reuse:true}),3);
});
test('mutation fences old in-flight display and invalidates even after uncertain write',async()=>{
 const x=createPersonReadScope();x.setScope('u','f','A');let release;
 const old=x.read('u','f','display-persons',()=>new Promise(r=>release=r),{reuse:true});
 let reject;const mutation=x.withMutation('f',()=>new Promise((_,r)=>reject=r));
 release('old');await assert.rejects(old,/GRAPH_DATA_CHANGED/);
 assert.equal(await x.read('u','f','display-persons',async()=> 'during',{reuse:true}),'during');
 reject(Error('unknown'));await assert.rejects(mutation,/unknown/);
 assert.equal(await x.read('u','f','display-persons',async()=> 'new',{reuse:true}),'new');
});
test('unconfirmed cache and authorization denial cannot be reused',async()=>{
 const x=createPersonReadScope();x.setScope('u','f','A');let n=0;const work=async()=>++n;
 await x.read('u','f','display-persons',work,{reuse:true,cacheable:()=>false});
 assert.equal(await x.read('u','f','display-persons',work,{reuse:true}),2);
 await assert.rejects(x.read('u','f','display-persons',async()=>{throw Object.assign(Error('denied'),{code:'firestore/permission-denied'});},{forceServer:true}),/denied/);
 assert.equal(await x.read('u','f','display-persons',work,{reuse:true}),3);
});
test('display-only adapter never substitutes for publication authority',()=>{
 const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'../../..');
 const read=p=>fs.readFileSync(path.join(root,p),'utf8');
 assert.ok(read('src/hooks/family/useFamilyPersonDirectory.ts').includes('familyGraphService.listDisplayPersons(familyId)'));
 assert.ok(read('src/services/moments/momentsService.ts').includes('familyGraphRepository.listPersons(familyId,true)'));
});
