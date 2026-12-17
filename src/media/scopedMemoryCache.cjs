'use strict';
// Generic in-memory immutable media cache. No persistence, tokens, or Firebase calls.
// Adapter must provide canonical scope+resource+revision+variant keys and a live authorization proof.
// A cache hit is NEVER authorization. Runtime integration requires security and parity gates.
// Internal bounded storage primitive: eviction only, never an authorization decision.
function createBoundedMemoryStore({maxEntries,maxBytes,ttlMs,clock=Date.now}){
 const positive=n=>Number.isSafeInteger(n)&&n>0;
 if(![maxEntries,maxBytes,ttlMs].every(positive)||typeof clock!=='function')throw Error('CACHE_CONFIG');
 const entries=new Map();let bytes=0;
 const remove=key=>{const entry=entries.get(key);if(!entry)return false;bytes-=entry.bytes;return entries.delete(key);};
 const inspect=(key,now=clock())=>{const entry=entries.get(key);if(!entry)return {state:'absent'};if(!Number.isFinite(now)||now<entry.at||now-entry.at>=ttlMs){remove(key);return {state:'expired'};}return {state:'hit',entry};};
 const peek=(key,now=clock())=>inspect(key,now).entry;
 const get=(key,now=clock())=>{const entry=peek(key,now);if(entry){entries.delete(key);entries.set(key,entry);}return entry;};
 const put=(key,value,size,at=clock())=>{
  if(!positive(size)||!Number.isFinite(at))throw Error('CACHE_VALUE');
  remove(key);
  if(size>maxBytes)return false;
  // An old entry can become most-recently-used just before it expires.
  // Reclaim stale entries before evicting a fresh LRU under pressure.
  if(entries.size>=maxEntries||bytes+size>maxBytes){
   for(const [k,e] of entries)if(at>=e.at&&at-e.at>=ttlMs)remove(k);
  }
  entries.set(key,{value,bytes:size,at});bytes+=size;
  while(entries.size>maxEntries||bytes>maxBytes)remove(entries.keys().next().value);
  return true;
 };
 // Admission protects already-retained entries of the current article against
 // sequential scan thrashing. Expired entries are pruned; no budget increase.
 const putProtected=(key,value,size,canEvict,at=clock())=>{
  if(!positive(size)||!Number.isFinite(at)||typeof canEvict!=='function')throw Error('CACHE_VALUE');
  if(size>maxBytes)return false;
  for(const k of entries.keys())peek(k,at);
  const existing=entries.get(key);let projectedBytes=bytes-(existing?.bytes??0)+size,projectedCount=entries.size-(existing?1:0)+1;
  const victims=[];
  for(const [k,e] of entries){if(projectedBytes<=maxBytes&&projectedCount<=maxEntries)break;if(k===key||!canEvict(k))continue;victims.push(k);projectedBytes-=e.bytes;projectedCount--;}
  if(projectedBytes>maxBytes||projectedCount>maxEntries)return false;
  for(const k of victims)remove(k);remove(key);entries.set(key,{value,bytes:size,at});bytes+=size;return true;
 };
 return Object.freeze({inspect,peek,get,put,putProtected,delete:remove,keys:()=>entries.keys(),clear(){entries.clear();bytes=0;},stats:()=>({entries:entries.size,bytes})});
}
function createScopedMemoryCache({maxEntries=24,maxBytes=12*1024*1024,ttlMs=60000,maxActive=4,clock=()=>globalThis.performance?.now?.()??Date.now(),makeController=()=>new AbortController()}={}){
 const positive=n=>Number.isSafeInteger(n)&&n>0;
 if(![maxEntries,maxBytes,ttlMs,maxActive].every(positive)||typeof clock!=='function'||typeof makeController!=='function')throw Error('CACHE_CONFIG');
 let current=null,active=0;
 const failure=code=>Object.assign(Error(code),{code});
 function retire(scope){
  if(!scope)return;
  scope.alive=false;scope.values.clear();
  for(const flight of scope.flights.values())flight.controller.abort();
  scope.flights.clear();
 }
 function activateScope(){
  retire(current);
  const scope={alive:true,values:createBoundedMemoryStore({maxEntries,maxBytes,ttlMs,clock}),flights:new Map()};current=scope;
  const live=()=>scope.alive&&current===scope;
  const check=(key,authorize)=>{
   if(!live())throw failure('CACHE_SCOPE_CHANGED');
   if(typeof key!=='string'||!key.length||key.length>1024||typeof authorize!=='function')throw failure('CACHE_INPUT');
   // Must consult a currently valid external authorization proof, not the cache.
   if(authorize()!==true)throw failure('CACHE_FORBIDDEN');
   if(!live())throw failure('CACHE_SCOPE_CHANGED');
  };
  const drop=key=>scope.values.delete(key);
  const invalidate=key=>{
   if(!live())return;
   drop(key);const flight=scope.flights.get(key);
   if(flight){scope.flights.delete(key);flight.controller.abort();}
  };
  async function load(key,{authorize,loader}={}){
   check(key,authorize);
   if(typeof loader!=='function')throw failure('CACHE_INPUT');
   const hit=scope.values.get(key);
   if(hit)return hit.value;
   let flight=scope.flights.get(key);
   if(!flight){
    // Root Task Core will own waiting/priority; no unbounded queue here.
    if(active>=maxActive)throw failure('CACHE_BUSY');
    const controller=makeController();
    flight={controller,promise:null,waiters:0};
    scope.flights.set(key,flight);active++;
    const owned=flight;
    const fence=()=>{if(!live()||scope.flights.get(key)!==owned||controller.signal.aborted)throw failure('CACHE_SCOPE_CHANGED');};
    flight.promise=Promise.resolve().then(()=>{
     fence();check(key,authorize);fence();return loader(controller.signal);
    }).then(result=>{
     fence();check(key,authorize);fence();
     if(!result||!Object.prototype.hasOwnProperty.call(result,'value')||!positive(result.bytes))throw failure('CACHE_VALUE');
     scope.values.put(key,result.value,result.bytes);
     return result.value;
    }).finally(()=>{active--;});
   }
   const attached=flight;attached.waiters++;
   try{
    const value=await attached.promise;
    if(!live()||attached.controller.signal.aborted)throw failure('CACHE_SCOPE_CHANGED');
    check(key,authorize);
    if(attached.controller.signal.aborted)throw failure('CACHE_SCOPE_CHANGED');
    return value;
   }finally{
    attached.waiters--;
    if(!attached.waiters&&scope.flights.get(key)===attached)scope.flights.delete(key);
   }
  }
  return Object.freeze({load,invalidate,close(){if(live()){retire(scope);current=null;}},stats(){return {...(live()?scope.values.stats():{entries:0,bytes:0}),active};}});
 }
 return Object.freeze({activateScope});
}
module.exports={createScopedMemoryCache,createBoundedMemoryStore};
