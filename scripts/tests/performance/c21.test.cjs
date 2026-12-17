'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');
const native=require('node:fs').existsSync('ANDROID_SOURCE_MANIFEST.json');
const root=native?'src/features/learning':'src/learning';
const {createArticleReaderCache}=require(path.resolve(root,'articleReaderCache.cjs'));
const {createPairReader}=require(path.resolve(root,'articlePairReader.cjs'));
const {createWarmPolicy}=require(path.resolve('src/media/articleReaderPolicy.cjs'));
const ids='abcdef'.split('').map(x=>x.repeat(64));
test('C21 family reader retries a transient failure once and reuses successful bytes',async()=>{
 let attempts=0;
 const warm={pairReads:true,valid:()=>true,get(){},getBinary(){},put(){},drop(){}};
 const cache=createArticleReaderCache(async b=>{
  if(++attempts===1)throw Object.assign(Error(),{code:'NETWORK_ERROR'});
  return {dataUrl:'data:image/jpeg;base64,YQ=='};
 },ids[5],1,{warm});
 await Promise.all([cache(ids[0]),cache(ids[0])]);await cache(ids[0]);
 assert.equal(attempts,2);assert.equal(cache.stats().queueTiming.recovered,1);cache.close();
});
test('C21 never retries access denial or a closed reader',async()=>{
 for(const code of ['INVALID_TOKEN','ARTICLE_CHANGED','NOT_FAMILY_MEMBER','NETWORK_ERROR']){
  let attempts=0;const warm={pairReads:true,valid:()=>true,get(){},getBinary(){}};
  const cache=createArticleReaderCache(async()=>{attempts++;if(code==='NETWORK_ERROR')setTimeout(cache.close,10);throw Object.assign(Error(code),{code});},ids[5],1,{warm});
  await assert.rejects(cache(ids[0]));assert.equal(attempts,1);cache.close();
 }
});
test('C21 reports measured sharing separately from legacy samples',()=>{
 const {transportAudit}=require(path.resolve(native?'src/services/performance':'src/performance','transportAudit.cjs'));
 const event={metric:'apiCompleted',action:'readArticleMedia',attemptId:1,durationMs:120};
 const counts={sharedVerify:1,sharedMembership:0,sharedHeader:0,sharedArticle:1,firstRuntimeRead:0};
 const group=transportAudit([event,{...event,attemptId:2,serverTiming:{counts,phases:{firebaseVerify:{ms:48}}}}]).groups[0];
 assert.equal(group.gatewaySharing.samples,1);assert.equal(group.gatewaySharing.sharedVerify,1);assert.equal(group.firebaseVerify.medianMs,48);
 assert.equal(transportAudit([event]).groups[0].gatewaySharing,null);
});

test('C21 cold reader without size proof uses single reads and coalesces duplicate demand',async()=>{
 const mediaIds=Array.from({length:18},(_,i)=>i.toString(16).padStart(64,'0'));
 const policy=createWarmPolicy({article:{},mediaIds,valid:()=>true,warmValid:()=>false});
 const warm={...policy,pairReads:true,getBinary:policy.get};
 const starts=[];
 const cache=createArticleReaderCache(async b=>{
  starts.push(b.assetId);return {dataUrl:'data:image/png;base64,AAAA'};
 },ids[5],1,{warm,preferBlob:true,limit:3});
 await Promise.all([...mediaIds,mediaIds[0]].map(id=>cache(id)));
 assert.deepEqual(starts,mediaIds);cache.close();
});
