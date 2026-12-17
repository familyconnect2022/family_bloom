'use strict';
const {createWarmPolicy}=require('../../media/articleReaderPolicy.cjs');
const {createBoundedMemoryStore}=require('../../media/scopedMemoryCache.cjs');
const {validBinary,fromDataUrl,toDataUrl}=require('../../media/nativeArticleBinary.cjs');
const PAGE_SIZE=15, DEBOUNCE_MS=450, QUERY_TTL=300000, MAX_QUERY_CACHE=24, MAX_ROWS=1500;
const normalize=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
let current=null;
function setArticleCatalogScope(uid,fid,epoch=''){
 const key=uid&&fid?JSON.stringify([uid,fid,epoch]):'';
 if(current?.key===key)return;
 if(current){current.alive=false;for(const s of Object.values(current.feeds)){s.stop?.();s.listeners.clear();s.pages.clear();s.flights.clear();}current.covers.clear();current.coverFlights.clear();current.readerBytes.clear();current.display.clear();}
 current=key?{key,uid,fid,alive:true,feeds:{},display:createBoundedMemoryStore({maxEntries:4,maxBytes:6*1024*1024,ttlMs:60000}),covers:new Map(),coverFlights:new Map(),readerBytes:createBoundedMemoryStore({maxEntries:48,maxBytes:24*1024*1024,ttlMs:60000})}:null;
}
function getCatalogFeed(uid,fid,scope){
 if(!current||!current.alive||current.uid!==uid||current.fid!==fid)return null;
 const session=current;
 return session.feeds[scope]??=( {session,scope,stats:null,statsError:false,watching:false,watchToken:null,stop:null,bootstrap:null,listeners:new Set(),pages:new Map(),flights:new Map(),generation:0,query:'',category:'all',scrolls:new Map()} );
}
const live=f=>f.session.alive&&current===f.session;
const emit=f=>{if(live(f))for(const fn of f.listeners)fn();};
function validStats(s){return !!s&&s.version===1&&Number.isSafeInteger(s.revision)&&s.revision>=0&&s.counts&&typeof s.counts==='object'&&Number.isSafeInteger(s.counts.all)&&s.counts.all>=0&&Object.values(s.counts).every(n=>Number.isSafeInteger(n)&&n>=0);}
function acceptStats(f,s){if(!live(f)||!validStats(s))return false;if(f.stats&&s.revision<f.stats.revision)return false;if(f.stats&&f.stats.revision===s.revision){if(Object.keys({...f.stats.counts,...s.counts}).some(k=>f.stats.counts[k]!==s.counts[k])){f.statsError=true;emit(f);return false;}return true;}if(f.stats){f.session.display.clear();f.generation++;f.pages.clear();f.flights.clear();for(const k of f.session.coverFlights.keys())if(JSON.parse(k)[0]===f.scope)f.session.coverFlights.delete(k);for(const k of f.session.readerBytes.keys())if(JSON.parse(k)[0]===f.scope)f.session.readerBytes.delete(k);}f.stats=s;emit(f);return true;}
function subscribeStats(f,fn){f.listeners.add(fn);return()=>f.listeners.delete(fn);}
// A replaced listener and its fallback request never own the new watch's state.
function startStats(f,request,watch){if(!live(f)||f.watching)return;f.watching=true;
 const token={};f.watchToken=token;const active=()=>live(f)&&f.watchToken===token;
 const bootstrap=()=>{if(!active()||f.bootstrap)return;const job=Promise.resolve().then(()=>{if(!active())throw Error('CATALOG_SCOPE_CHANGED');return request({action:'getArticleStats',scope:f.scope});}).then(r=>{if(!active())return;if(!acceptStats(f,r.stats))throw Error('INVALID_STATS');if(f.statsError){f.statsError=false;emit(f);}}).catch(()=>{if(active()){f.statsError=true;emit(f);}}).finally(()=>{if(f.bootstrap===job)f.bootstrap=null;});f.bootstrap=job;};
 const failed=()=>{if(!active())return;f.statsError=true;emit(f);if(!f.stats)bootstrap();};
 try{const stop=watch(s=>{if(!active())return;if(s===null){bootstrap();return;}if(!validStats(s)){failed();return;}const hadError=f.statsError;f.statsError=false;acceptStats(f,s);if(hadError)emit(f);},failed);if(active())f.stop=stop;else stop?.();}catch{failed();}
}
function retryStats(f,request,watch){if(!live(f))return;f.watchToken=null;f.bootstrap=null;const stop=f.stop;f.stop=null;f.watching=false;f.statsError=false;stop?.();startStats(f,request,watch);emit(f);}
const queryKey=(category,query)=>JSON.stringify([category,query]);
function cachedPage(f,category,q,skipStatsShortcut=false){if(!live(f))return null;const key=queryKey(category,q),entry=f.pages.get(key);if(!entry||skipStatsShortcut&&entry.statsShortcut||q&&Date.now()-entry.at>QUERY_TTL)return null;f.pages.delete(key);f.pages.set(key,entry);return entry;}
async function loadCatalogPage(f,category,q,request,validate,cursor=null,force=false,skipStatsShortcut=false){
 if(!live(f))throw Error('CATALOG_SCOPE_CHANGED');
 const key=queryKey(category,q),existing=cursor?f.pages.get(key):cachedPage(f,category,q,skipStatsShortcut);
 if(!cursor&&!force&&existing)return existing;
 if(!skipStatsShortcut&&!cursor&&!force&&!f.statsError&&f.stats?.counts[category]===0){const entry={rows:[],cursor:null,at:Date.now(),statsShortcut:true};f.pages.set(key,entry);while(f.pages.size>MAX_QUERY_CACHE)f.pages.delete(f.pages.keys().next().value);return entry;}
 if(cursor&&(!existing||existing.cursor!==cursor))return existing;
 const token=JSON.stringify([key,cursor]),inflight=f.flights.get(token);if(inflight)return inflight;
 const headToken=JSON.stringify([key,null]);
 // Do not append an old page while an explicit first-page replacement is pending.
 if(cursor&&f.flights.has(headToken))return f.flights.get(headToken);
 if(!cursor&&force)for(const k of f.flights.keys()){const [query,c]=JSON.parse(k);if(query===key&&c!==null)f.flights.delete(k);}
 const generation=f.generation;
 const check=()=>{if(!live(f)||generation!==f.generation||f.flights.get(token)!==job)throw Error('CATALOG_SCOPE_CHANGED');};
 const job=Promise.resolve().then(()=>{check();return request({action:f.scope==='community'?'searchCommunityArticles':'searchArticles',category,query:q,limit:PAGE_SIZE,...(cursor?{cursor}:{})});}).then(r=>{
  check();
  if(!Array.isArray(r.articles)||r.articles.length>PAGE_SIZE||!r.articles.every(validate)||r.cursor!==null&&(typeof r.cursor!=='string'||r.cursor.length>300||!/^[A-Za-z0-9_-]+$/.test(r.cursor)||r.cursor===cursor))throw Error('INVALID_ARTICLE_LIST');
  const old=cursor?f.pages.get(key):null;if(cursor&&old?.cursor!==cursor)return old??null;
  const rows=new Map((old?.rows??[]).map(a=>[a.articleId,a]));for(const a of r.articles){const previous=rows.get(a.articleId);rows.set(a.articleId,previous&&JSON.stringify(previous)===JSON.stringify(a)?previous:a);}
  const entry={rows:[...rows.values()].slice(0,MAX_ROWS),cursor:rows.size>=MAX_ROWS?null:r.cursor,at:Date.now()};
  f.pages.delete(key);f.pages.set(key,entry);while(f.pages.size>MAX_QUERY_CACHE||f.pages.size>1&&[...f.pages.values()].reduce((n,v)=>n+v.rows.length,0)>4000)f.pages.delete(f.pages.keys().next().value);return entry;
 }).finally(()=>{if(f.flights.get(token)===job)f.flights.delete(token);});f.flights.set(token,job);return job;
}
const coverKey=(f,a)=>JSON.stringify([f.scope,a.articleId,a.articleRevision,a.coverMediaId]);
function peekCatalogCover(f,a){return live(f)?f.session.covers.get(coverKey(f,a)):undefined;}
function forgetCatalogCover(f,a){if(live(f)){const k=coverKey(f,a);f.session.covers.delete(k);f.session.coverFlights.delete(k);}}
async function loadCatalogCover(f,a,request){if(!live(f))throw Error('CATALOG_SCOPE_CHANGED');if(!a.coverMediaId)return null;const k=coverKey(f,a),s=f.session,hit=s.covers.get(k);if(hit)return hit;const pending=s.coverFlights.get(k);if(pending)return pending;
 const check=()=>{if(!live(f)||s.coverFlights.get(k)!==job)throw Error('CATALOG_SCOPE_CHANGED');};
 const job=Promise.resolve().then(()=>{check();return request({action:f.scope==='community'?'readCommunityArticleMedia':'readArticleMedia',articleId:a.articleId,expectedArticleRevision:a.articleRevision,assetId:a.coverMediaId,...(f.scope==="family"?{_clientArticleBinary:true}:{})});}).then(r=>{check();const src=validBinary(r.imageBytes)?toDataUrl(r.imageBytes):r.dataUrl;if(typeof src!=='string'||src.length>2800000||!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(src))throw Error('INVALID_IMAGE');s.covers.set(k,src);let size=[...s.covers.values()].reduce((n,v)=>n+v.length,0);while(s.covers.size>48||size>12000000){const first=s.covers.keys().next().value;size-=s.covers.get(first).length;s.covers.delete(first);}return src;}).finally(()=>{if(s.coverFlights.get(k)===job)s.coverFlights.delete(k);});s.coverFlights.set(k,job);return job;
}
function invalidateArticleCatalog(){if(!current)return;current.readerBytes.clear();current.display.clear();current.covers.clear();current.coverFlights.clear();for(const f of Object.values(current.feeds)){f.generation++;f.pages.clear();f.flights.clear();emit(f);}}
const readerKey=(scope,a,id)=>JSON.stringify([scope,a.articleId,a.articleRevision,id]);
function hasWarmReaderBytes(f,a){if(!f||!live(f))return false;for(const k of f.session.readerBytes.keys()){const v=JSON.parse(k);if(v[0]===f.scope&&v[1]===a.articleId&&v[2]===a.articleRevision&&f.session.readerBytes.peek(k))return true;}return false;}
function createWarmReaderHandle(f,a,envelope,metadata,isolated){
 if(!f||!live(f))return undefined;
 const generation=f.generation,store=isolated??f.session.readerBytes,valid=()=>live(f),warmValid=()=>valid()&&f.generation===generation;
 const h=createWarmPolicy({store,scope:f.scope,article:a,mediaIds:envelope.mediaIds,metadata,valid,warmValid,describe:v=>validBinary(v)?{bytes:v.data.byteLength,format:v.format}:null});
 // Only retain the leading viewport. Identity must match bytes already
 // authorized by the reader. Never serve a URL from an asset ID alone.
 const leading=new Set(envelope.mediaIds.slice(0,3));
 function render(id,value,convert){
  if(isolated||!warmValid()||!leading.has(id))return convert(value);
  const cache=f.session.display,k=readerKey(f.scope,a,id),hit=cache.get(k);
  if(hit?.value.binary===value)return hit.value.uri;
  const uri=convert(value);
  cache.put(k,{binary:value,uri},value.data.byteLength+uri.length*2);
  return uri;
 }
 return {...h,pairReads:!isolated&&f.scope==='family',render,getBinary:h.get,get(id){const v=h.get(id);return v?toDataUrl(v):undefined;},put(id,value){const v=validBinary(value)?value:fromDataUrl(value);if(v)h.put(id,v);}};
}
function createWarmReaderProbe(f){
 if(!f||!live(f))return null;
 const generation=f.generation,store=createBoundedMemoryStore({maxEntries:48,maxBytes:24*1024*1024,ttlMs:60000});let closed=false;
 const valid=()=>!closed&&live(f)&&generation===f.generation;
 return {valid,handle(a,e,m){if(!valid())throw Error('READER_SCOPE_CHANGED');const h=createWarmReaderHandle(f,a,e,m,store);return {valid:()=>valid()&&h.valid(),get:id=>valid()?h.get(id):undefined,getBinary:id=>valid()?h.getBinary(id):undefined,put:(id,b)=>{if(valid())h.put(id,b);},drop:id=>{if(valid())h.drop(id);},diagnostics:()=>h.diagnostics()};},stats:()=>store.stats(),close(){closed=true;store.clear();}};
}
module.exports={hasWarmReaderBytes,createWarmReaderHandle,createWarmReaderProbe,PAGE_SIZE,DEBOUNCE_MS,normalize,setArticleCatalogScope,getCatalogFeed,subscribeStats,startStats,retryStats,cachedPage,loadCatalogPage,peekCatalogCover,forgetCatalogCover,loadCatalogCover,invalidateArticleCatalog};
