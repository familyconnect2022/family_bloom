'use strict';
const {isCacheFresh,isAuthorizationError}=require('../performance/cachePolicy.cjs');
// Display-only RAM projection. A fresh cache is never authorization.
const DISPLAY_TTL_MS=10000;
function createPersonReadScope({clock=Date.now,scopeError='GRAPH_SCOPE_CHANGED',dataError='GRAPH_DATA_CHANGED'}={}){
 let scope=null,scopeEpoch=0,dataEpoch=0;
 const pending=new Map(),settled=new Map(),mutations=new Map();
 const matches=(uid,fid)=>!!scope&&JSON.parse(scope).slice(0,2).every((v,i)=>v===[uid,fid][i]);
 function clear(){dataEpoch++;pending.clear();settled.clear();}
 function setScope(uid,fid,stamp){
  const next=uid&&fid&&stamp?JSON.stringify([uid,fid,stamp]):null;
  if(next!==scope){scope=next;scopeEpoch++;clear();}
 }
 function invalidate(fid){if(scope&&JSON.parse(scope)[1]===fid)clear();}
 async function withMutation(fid,work){
  mutations.set(fid,(mutations.get(fid)||0)+1);invalidate(fid);
  try{return await work();}
  finally{const n=(mutations.get(fid)||1)-1;if(n)mutations.set(fid,n);else mutations.delete(fid);invalidate(fid);}
 }
 function read(uid,fid,kind,work,{reuse=false,forceServer=false,cacheable=()=>true}={}){
  const se=scopeEpoch,de=dataEpoch,matched=matches(uid,fid);
  const share=matched&&!forceServer&&!mutations.has(fid);
  const key=JSON.stringify([uid,fid,kind]);
  const check=()=>{if(se!==scopeEpoch)throw Error(scopeError);if(matched&&de!==dataEpoch)throw Error(dataError);};
  // An explicit refresh supersedes older display work for this query only.
  // It still bypasses sharing and never populates the display cache.
  if(matched&&forceServer){settled.delete(key);pending.delete(key);}
  if(share&&pending.has(key))return pending.get(key);
  const cached=settled.get(key);
  if(share&&reuse&&cached&&isCacheFresh(cached.at,clock(),DISPLAY_TTL_MS)){
   return Promise.resolve().then(()=>{check();if(settled.get(key)!==cached)throw Error(dataError);return cached.value;});
  }
  if(cached&&!isCacheFresh(cached.at,clock(),DISPLAY_TTL_MS))settled.delete(key);
  let raw;try{check();raw=Promise.resolve(work());}catch(e){raw=Promise.reject(e);}
  const request=raw.then(value=>{
   check();
   if(share&&pending.get(key)!==request)throw Error(dataError);
   if(share&&reuse&&cacheable(value)){
    settled.set(key,{at:clock(),value});while(settled.size>8)settled.delete(settled.keys().next().value);
   }
   return value;
  },error=>{if(matched&&se===scopeEpoch&&de===dataEpoch&&isAuthorizationError(error))invalidate(fid);throw error;});
  if(share&&se===scopeEpoch&&de===dataEpoch)pending.set(key,request);
  const release=()=>{if(pending.get(key)===request)pending.delete(key);};
  void request.then(release,release);
  return request;
 }
 return {setScope,read,invalidate,withMutation};
}
const personReadScope=createPersonReadScope();
module.exports={createPersonReadScope,personReadScope,DISPLAY_TTL_MS};
