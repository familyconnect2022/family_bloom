'use strict';
const {createBoundedMemoryStore}=require('../../media/scopedMemoryCache.cjs');
const validId=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const {dataInfo,responseImage,toDataUrl}=require('../../media/nativeArticleBinary.cjs');
// Retain compact bytes; convert only at the native display boundary.
function createArticleReaderCache(request,articleId,articleRevision,{mark=()=>{},warm,clock=Date.now,maxEntries=24,maxBytes=24*1024*1024,ttlMs=60000,limit=2}={}){
 const images=createBoundedMemoryStore({maxEntries,maxBytes,ttlMs,clock});
 const flights=new Map(),waiting=[];let active=0,generation=0,closed=false;
 const fail=()=>Error('READER_SCOPE_CHANGED'),live=turn=>!closed&&turn===generation&&(!warm||warm.valid());
 const drain=()=>{
  while(!closed&&active<limit&&waiting.length){
   const high=waiting.findIndex(j=>j.priority===1),job=waiting.splice(high<0?0:high,1)[0];
   if(!live(job.turn)){job.reject(fail());continue;}
   active++;
   void Promise.resolve().then(()=>{if(!live(job.turn))throw fail();return job.work();}).then(job.resolve,job.reject).finally(()=>{active--;drain();});
  }
 };
 function load(assetId,retry=false,priority=0){
  const turn=generation;
  if(!live(turn))return Promise.reject(fail());
  if(!validId(assetId))return Promise.reject(Error('INVALID_IMAGE'));
  const pending=flights.get(assetId);
  if(pending){if(priority===1){const job=waiting.find(j=>j.assetId===assetId&&j.turn===turn);if(job)job.priority=1;}mark('imageCacheReuse');return pending;}
  if(retry){images.delete(assetId);warm?.drop(assetId);mark('imageRetry');}
  const hit=images.get(assetId);
  if(hit){mark('imageCacheReuse');return Promise.resolve(toDataUrl(hit.value));}
  const reused=warm?.getBinary(assetId);
  if(reused){images.put(assetId,reused,reused.data.byteLength);mark('imageCacheReuse');return Promise.resolve(toDataUrl(reused));}
  mark('imageCacheMiss');
  const promise=new Promise((resolve,reject)=>{waiting.push({turn,assetId,priority,resolve,reject,work:async()=>{
   const r=await request({action:'readArticleMedia',articleId,expectedArticleRevision:articleRevision,assetId,_clientArticleBinary:true});
   if(!live(turn))throw fail();
   const value=responseImage(r);if(!value)throw Error('INVALID_IMAGE');
   images.put(assetId,value,value.data.byteLength);warm?.put(assetId,value);return toDataUrl(value);
  }});drain();});
  flights.set(assetId,promise);
  const clear=()=>{if(flights.get(assetId)===promise)flights.delete(assetId);};void promise.then(clear,clear);return promise;
 }
 load.activate=()=>{closed=false;drain();};
 load.close=()=>{if(closed)return;closed=true;generation++;images.clear();flights.clear();for(const j of waiting.splice(0))j.reject(fail());};
 load.stats=()=>({...images.stats(),active,queued:waiting.length});
 return load;
}
module.exports={createArticleReaderCache,dataInfo};
