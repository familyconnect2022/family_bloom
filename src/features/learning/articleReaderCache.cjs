'use strict';
const {reading}=require('../../services/performance/reading.cjs');
const {createReadAhead,createViewerDemand,createMediaScheduler}=require('../../media/articleReaderPolicy.cjs');
const {createBoundedMemoryStore}=require('../../media/scopedMemoryCache.cjs');
const validId=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const {dataInfo,responseImage,toDataUrl}=require('../../media/nativeArticleBinary.cjs');
// Retain compact bytes; convert only at the native display boundary.
function createArticleReaderCache(request,articleId,articleRevision,{mark=()=>{},warm,clock=Date.now,maxEntries=24,maxBytes=24*1024*1024,ttlMs=60000,limit=2}={}){
 const images=createBoundedMemoryStore({maxEntries,maxBytes,ttlMs,clock});
 const flights=new Map();let generation=0,closed=false;
 const fail=()=>Error('READER_SCOPE_CHANGED'),live=turn=>!closed&&turn===generation&&(!warm||warm.valid());
 const scheduler=createMediaScheduler({limit,live});
 const ahead=createReadAhead({live:()=>live(generation),stats:()=>load.stats(),limit:()=>limit,sizeOf:warm?.sizeOf,clock});
 const viewer=createViewerDemand({scheduler,flights,plan:ahead,turn:()=>generation});
 const conversion={calls:0,totalMs:0,maxMs:0,fastCalls:0};
 const convert=value=>{const now=()=>globalThis.performance?.now?.()??Date.now(),start=now();const src=toDataUrl(value),ms=Math.max(0,now()-start);conversion.calls++;conversion.totalMs+=ms;conversion.maxMs=Math.max(conversion.maxMs,ms);if(typeof value.data.toBase64==='function')conversion.fastCalls++;return src;};
 // Coalesce simultaneous display requests only until the next microtask.
 // The session may reuse a bounded preview only after a verified binary hit.
 const render=(id,value)=>warm?.render?warm.render(id,value,convert):convert(value);
 function display(assetId,value,turn){
  const promise=Promise.resolve().then(()=>{
   if(!live(turn))throw fail();
   return render(assetId,value);
  });
  flights.set(assetId,promise);
  const clear=()=>{if(flights.get(assetId)===promise)flights.delete(assetId);};
  void promise.then(clear,clear);
  return promise;
 }
 const paired=warm?.pairReads?require('./articlePairReader.cjs').createPairReader(request,live,warm.sizeOf):request;
 const queue={advanced:0,visibleStarts:0,visibleWaitMs:0,visibleMaxMs:0,samples:0,totalMs:0,maxMs:0,retries:0,recovered:0};
 async function readMedia(body,turn,retry,isolated=false){
  // Only pair later misses with verified size hints. A cold reader has no proof yet.
  const solo=isolated||warm?.independentLeading&&(warm.isLeading(body.assetId)||!warm.sizeOf(body.assetId));
  const send=solo?request:paired;
  try{return await send(body,turn,retry);}
  catch(error){
   // Retry a transient transport failure once, only while the family reader is live.
   if(!warm?.pairReads||retry||!live(turn)||body._clientArticleSignal?.aborted||
      !['NETWORK_ERROR','REQUEST_TIMEOUT'].includes(error?.code)||error?.httpStatus>=400)throw error;
   await new Promise(resolve=>setTimeout(resolve,200));
   if(!live(turn)||body._clientArticleSignal?.aborted)throw fail();
   queue.retries++;mark('imageRetry');
   const value=await request(body);
   if(!live(turn))throw fail();
   queue.recovered++;return value;
  }
 }
 function load(assetId,retry=false,priority=0){
  const turn=generation;
  if(!live(turn))return Promise.reject(fail());
  if(!validId(assetId))return Promise.reject(Error('INVALID_IMAGE'));
  // Promote only demand already admitted by viewport or explicit tap.
  if(priority===1)priority=3;
  else if(warm?.pairReads&&warm.isLeading?.(assetId))priority=1;
  const pending=flights.get(assetId);
  if(pending){viewer.join(assetId,priority);if(priority>0)scheduler.promote(turn,assetId,priority);mark('imageCacheReuse');return pending;}
  if(retry){images.delete(assetId);warm?.drop(assetId);mark('imageRetry');}
  const hit=images.get(assetId);
  if(hit){reading.owner(load)?.hit();mark('imageCacheReuse');return display(assetId,hit.value,turn);}
  const reused=warm?.getBinary(assetId);
  if(reused){reading.owner(load)?.hit();images.put(assetId,reused,reused.data.byteLength);mark('imageCacheReuse');return display(assetId,reused,turn);}
  mark('imageCacheMiss');
  const dedicated=viewer.start(assetId,priority);
  const queuedAt=clock();
  const promise=scheduler.schedule(turn,assetId,priority,async({visible,advanced})=>{
   const wait=Math.max(0,Math.round(clock()-queuedAt));
   if(advanced)queue.advanced++;
   if(visible){queue.visibleStarts++;queue.visibleWaitMs+=wait;queue.visibleMaxMs=Math.max(queue.visibleMaxMs,wait);}
   queue.samples++;queue.totalMs+=wait;queue.maxMs=Math.max(queue.maxMs,wait);
   const signal=dedicated?.controller.signal??sessionController?.signal;
   if(signal?.aborted)throw fail();
   reading.owner(load)?.fetch();
   const r=await readMedia({action:'readArticleMedia',articleId,expectedArticleRevision:articleRevision,assetId,_clientArticleBinary:true,...(signal?{_clientArticleSignal:signal}:{})},turn,retry,!!dedicated);
   if(signal?.aborted)throw fail();
   if(!live(turn))throw fail();
   const value=responseImage(r);if(!value)throw Error('INVALID_IMAGE');
   reading.owner(load)?.bytes(assetId,value.data.byteLength);images.put(assetId,value,value.data.byteLength);warm?.put(assetId,value);
   // A validated JSON fallback already contains the display representation.
   // Keep binary as the cache authority and avoid encoding it a second time.
   if(!r.imageBytes&&typeof r.dataUrl==='string'){
    const original=()=>r.dataUrl;
    return warm?.render?warm.render(assetId,value,original):original();
   }
   return render(assetId,value);
  });
  flights.set(assetId,promise);
  const clear=()=>{viewer.done(assetId,dedicated);if(flights.get(assetId)===promise)flights.delete(assetId);};void promise.then(clear,clear);return promise;
 }
 load.ahead=ahead;
 load.focus=viewer.focus;
 load.watchQueued=(id,observe)=>scheduler.watch(generation,id,observe);
 let sessionController=null;
 load.activate=()=>{sessionController??=new AbortController();closed=false;scheduler.drain();};
 load.close=()=>{if(closed)return;closed=true;generation++;sessionController?.abort();sessionController=null;viewer.clear();ahead.clear();images.clear();flights.clear();scheduler.cancel();};
 load.conversionStats=()=>({...conversion});
 load.stats=()=>({queueTiming:{...queue,aheadStarts:ahead.started()},...images.stats(),...scheduler.stats()});
 return load;
}
module.exports={createArticleReaderCache,dataInfo};
