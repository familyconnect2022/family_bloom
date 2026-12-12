'use strict';
const {createMediaScheduler}=require('../../media/articleReaderPolicy.cjs');
const {createBoundedMemoryStore}=require('../../media/scopedMemoryCache.cjs');
const validId=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const {dataInfo,responseImage,toDataUrl}=require('../../media/nativeArticleBinary.cjs');
// Retain compact bytes; convert only at the native display boundary.
function createArticleReaderCache(request,articleId,articleRevision,{mark=()=>{},warm,clock=Date.now,maxEntries=24,maxBytes=24*1024*1024,ttlMs=60000,limit=2}={}){
 const images=createBoundedMemoryStore({maxEntries,maxBytes,ttlMs,clock});
 const flights=new Map();let generation=0,closed=false;
 const fail=()=>Error('READER_SCOPE_CHANGED'),live=turn=>!closed&&turn===generation&&(!warm||warm.valid());
 const scheduler=createMediaScheduler({limit,live});
 function load(assetId,retry=false,priority=0){
  const turn=generation;
  if(!live(turn))return Promise.reject(fail());
  if(!validId(assetId))return Promise.reject(Error('INVALID_IMAGE'));
  const pending=flights.get(assetId);
  if(pending){if(priority===1)scheduler.promote(turn,assetId);mark('imageCacheReuse');return pending;}
  if(retry){images.delete(assetId);warm?.drop(assetId);mark('imageRetry');}
  const hit=images.get(assetId);
  if(hit){mark('imageCacheReuse');return Promise.resolve(toDataUrl(hit.value));}
  const reused=warm?.getBinary(assetId);
  if(reused){images.put(assetId,reused,reused.data.byteLength);mark('imageCacheReuse');return Promise.resolve(toDataUrl(reused));}
  mark('imageCacheMiss');
  const promise=scheduler.schedule(turn,assetId,priority,async()=>{
   const r=await request({action:'readArticleMedia',articleId,expectedArticleRevision:articleRevision,assetId,_clientArticleBinary:true});
   if(!live(turn))throw fail();
   const value=responseImage(r);if(!value)throw Error('INVALID_IMAGE');
   images.put(assetId,value,value.data.byteLength);warm?.put(assetId,value);return toDataUrl(value);
  });
  flights.set(assetId,promise);
  const clear=()=>{if(flights.get(assetId)===promise)flights.delete(assetId);};void promise.then(clear,clear);return promise;
 }
 load.activate=()=>{closed=false;scheduler.drain();};
 load.close=()=>{if(closed)return;closed=true;generation++;images.clear();flights.clear();scheduler.cancel();};
 load.stats=()=>({...images.stats(),...scheduler.stats()});
 return load;
}
module.exports={createArticleReaderCache,dataInfo};
