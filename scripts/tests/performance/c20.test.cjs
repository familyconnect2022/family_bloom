'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');
const native=require('node:fs').existsSync('ANDROID_SOURCE_MANIFEST.json');
const root=native?'src/features/learning':'src/learning';
const {createArticleReaderCache}=require(path.resolve(root,'articleReaderCache.cjs'));
const {createPairReader}=require(path.resolve(root,'articlePairReader.cjs'));
const {createWarmPolicy}=require(path.resolve('src/media/articleReaderPolicy.cjs'));
const ids='abcdef'.split('').map(x=>x.repeat(64));
const body=(id,revision=1)=>({action:'readArticleMedia',articleId:ids[5],expectedArticleRevision:revision,assetId:id});
test('C20 avoids oversized pairs and separates revisions, with no speculative requests',async()=>{
 for(const [bytes,revision,calls] of [[1572864,1,2],[1572865,1,3],[1,2,3]]){
  const metadata=ids.map(assetId=>({assetId,bytes,format:'jpeg'}));
  const policy=createWarmPolicy({mediaIds:ids,metadata,article:{},warmValid:()=>true});
  const requests=[];
  const read=createPairReader(async b=>{requests.push(b);return b.assetIds?{images:b.assetIds.map(assetId=>({assetId}))}:b;},()=>true,policy.sizeOf);
  assert.deepEqual((await Promise.all([read(body(ids[0]),1),read(body(ids[1]),1),read(body(ids[2],revision),1)])).map(r=>r.assetId),ids.slice(0,3));
  assert.equal(requests.length,calls);
 }
});
test('C20 leading demand overtakes background work while keeping the concurrency cap',async()=>{
 const starts=[],waiting=[];
 const warm={pairReads:true,valid:()=>true,get(){},getBinary(){},put(){},drop(){},isLeading:id=>id===ids[0]};
 const reader=createArticleReaderCache(b=>new Promise(resolve=>{
  starts.push(b.assetId);
  waiting.push(()=>resolve({dataUrl:'data:image/jpeg;base64,YQ=='}));
 }),ids[5],1,{limit:3,warm,preferBlob:false});
 const jobs=[3,4,5,2,0].map(i=>reader(ids[i],i>=3));
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 await tick();assert.equal(starts.length,3);
 waiting.shift()();await tick();assert.equal(starts[3],ids[0]);
 while(waiting.length){waiting.shift()();await tick();}
 assert.equal((await Promise.all(jobs)).length,5);
 if(native)assert.equal(reader.conversionStats().calls,0);
 reader.close();
});
