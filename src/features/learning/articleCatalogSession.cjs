'use strict';
const {createBoundedMemoryStore}=require('../../media/scopedMemoryCache.cjs');
const {validBinary,fromDataUrl,toDataUrl}=require('../../media/nativeArticleBinary.cjs');
const PAGE_SIZE=15, DEBOUNCE_MS=450, QUERY_TTL=300000, MAX_QUERY_CACHE=24, MAX_ROWS=1500;
const normalize=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
let current=null;
function setArticleCatalogScope(uid,fid,epoch=''){
 const key=uid&&fid?JSON.stringify([uid,fid,epoch]):'';
 if(current?.key===key)return;
 if(current){current.alive=false;for(const s of Object.values(current.feeds)){s.stop?.();s.listeners.clear();s.pages.clear();s.flights.clear();}current.covers.clear();current.coverFlights.clear();current.readerBytes.clear();}
 current=key?{key,uid,fid,alive:true,feeds:{},covers:new Map(),coverFlights:new Map(),readerBytes:createBoundedMemoryStore({maxEntries:48,maxBytes:24*1024*1024,ttlMs:60000})}:null;
}
function getCatalogFeed(uid,fid,scope){
 if(!current||!current.alive||current.uid!==uid||current.fid!==fid)return null;
 const session=current;
 return session.feeds[scope]??=( {session,scope,stats:null,statsError:false,watching:false,stop:null,bootstrap:null,listeners:new Set(),pages:new Map(),flights:new Map(),generation:0,query:'',category:'all',scrolls:new Map()} );
}
const live=f=>f.session.alive&&current===f.session;
const emit=f=>{if(live(f))for(const fn of f.listeners)fn();};
function validStats(s){return !!s&&s.version===1&&Number.isSafeInteger(s.revision)&&s.revision>=0&&s.counts&&typeof s.counts==='object'&&Number.isSafeInteger(s.counts.all)&&s.counts.all>=0&&Object.values(s.counts).every(n=>Number.isSafeInteger(n)&&n>=0);}
function acceptStats(f,s){if(!live(f)||!validStats(s))return false;if(f.stats&&s.revision<f.stats.revision)return false;if(f.stats&&f.stats.revision===s.revision){if(Object.keys({...f.stats.counts,...s.counts}).some(k=>f.stats.counts[k]!==s.counts[k])){f.statsError=true;emit(f);return false;}return true;}if(f.stats){f.generation++;f.pages.clear();f.flights.clear();for(const k of f.session.readerBytes.keys())if(JSON.parse(k)[0]===f.scope)f.session.readerBytes.delete(k);}f.stats=s;emit(f);return true;}
function subscribeStats(f,fn){f.listeners.add(fn);return()=>f.listeners.delete(fn);}
function startStats(f,request,watch){if(!live(f)||f.watching)return;f.watching=true;
 const bootstrap=()=>{if(!live(f)||f.bootstrap)return;const job=Promise.resolve().then(()=>request({action:'getArticleStats',scope:f.scope})).then(r=>{if(!acceptStats(f,r.stats))throw Error('INVALID_STATS');if(f.statsError){f.statsError=false;emit(f);}}).catch(()=>{if(live(f)){f.statsError=true;emit(f);}}).finally(()=>{if(f.bootstrap===job)f.bootstrap=null;});f.bootstrap=job;};
 const failed=()=>{if(!live(f))return;f.statsError=true;emit(f);if(!f.stats)bootstrap();};
 try{f.stop=watch(s=>{if(!live(f))return;if(s===null){bootstrap();return;}if(!validStats(s)){failed();return;}const hadError=f.statsError;f.statsError=false;acceptStats(f,s);if(hadError)emit(f);},failed);}catch{failed();}
}
function retryStats(f,request,watch){f.stop?.();f.stop=null;f.watching=false;f.statsError=false;startStats(f,request,watch);emit(f);}
const queryKey=(category,query)=>JSON.stringify([category,query]);
function cachedPage(f,category,q,skipStatsShortcut=false){if(!live(f))return null;const key=queryKey(category,q),entry=f.pages.get(key);if(!entry||skipStatsShortcut&&entry.statsShortcut||q&&Date.now()-entry.at>QUERY_TTL)return null;f.pages.delete(key);f.pages.set(key,entry);return entry;}
async function loadCatalogPage(f,category,q,request,validate,cursor=null,force=false,skipStatsShortcut=false){
 if(!live(f))throw Error('CATALOG_SCOPE_CHANGED');
 const key=queryKey(category,q),existing=cursor?f.pages.get(key):cachedPage(f,category,q,skipStatsShortcut);
 if(!cursor&&!force&&existing)return existing;
 if(!skipStatsShortcut&&!cursor&&!force&&!f.statsError&&f.stats?.counts[category]===0){const entry={rows:[],cursor:null,at:Date.now(),statsShortcut:true};f.pages.set(key,entry);while(f.pages.size>MAX_QUERY_CACHE)f.pages.delete(f.pages.keys().next().value);return entry;}
 if(cursor&&(!existing||existing.cursor!==cursor))return existing;
 const token=JSON.stringify([key,cursor]),inflight=f.flights.get(token);if(inflight)return inflight;
 const generation=f.generation;
 const job=Promise.resolve().then(()=>request({action:f.scope==='community'?'searchCommunityArticles':'searchArticles',category,query:q,limit:PAGE_SIZE,...(cursor?{cursor}:{})})).then(r=>{
  if(!live(f)||generation!==f.generation)throw Error('CATALOG_SCOPE_CHANGED');
  if(!Array.isArray(r.articles)||r.articles.length>PAGE_SIZE||!r.articles.every(validate)||r.cursor!==null&&(typeof r.cursor!=='string'||r.cursor.length>300||!/^[A-Za-z0-9_-]+$/.test(r.cursor)||r.cursor===cursor))throw Error('INVALID_ARTICLE_LIST');
  const old=cursor?f.pages.get(key):null;if(cursor&&old?.cursor!==cursor)return old??null;
  const rows=new Map((old?.rows??[]).map(a=>[a.articleId,a]));for(const a of r.articles){const previous=rows.get(a.articleId);rows.set(a.articleId,previous&&JSON.stringify(previous)===JSON.stringify(a)?previous:a);}
  const entry={rows:[...rows.values()].slice(0,MAX_ROWS),cursor:rows.size>=MAX_ROWS?null:r.cursor,at:Date.now()};
  f.pages.delete(key);f.pages.set(key,entry);while(f.pages.size>MAX_QUERY_CACHE||f.pages.size>1&&[...f.pages.values()].reduce((n,v)=>n+v.rows.length,0)>4000)f.pages.delete(f.pages.keys().next().value);return entry;
 }).finally(()=>{if(f.flights.get(token)===job)f.flights.delete(token);});f.flights.set(token,job);return job;
}
const coverKey=(f,a)=>JSON.stringify([f.scope,a.articleId,a.articleRevision,a.coverMediaId]);
function peekCatalogCover(f,a){return live(f)?f.session.covers.get(coverKey(f,a)):undefined;}
function forgetCatalogCover(f,a){if(live(f))f.session.covers.delete(coverKey(f,a));}
async function loadCatalogCover(f,a,request){if(!live(f))throw Error('CATALOG_SCOPE_CHANGED');if(!a.coverMediaId)return null;const k=coverKey(f,a),s=f.session,hit=s.covers.get(k);if(hit)return hit;const pending=s.coverFlights.get(k);if(pending)return pending;
 const job=Promise.resolve().then(()=>request({action:f.scope==='community'?'readCommunityArticleMedia':'readArticleMedia',articleId:a.articleId,expectedArticleRevision:a.articleRevision,assetId:a.coverMediaId})).then(r=>{if(!live(f))throw Error('CATALOG_SCOPE_CHANGED');const src=r.dataUrl;if(typeof src!=='string'||src.length>2800000||!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(src))throw Error('INVALID_IMAGE');s.covers.set(k,src);let size=[...s.covers.values()].reduce((n,v)=>n+v.length,0);while(s.covers.size>48||size>12000000){const first=s.covers.keys().next().value;size-=s.covers.get(first).length;s.covers.delete(first);}return src;}).finally(()=>{if(s.coverFlights.get(k)===job)s.coverFlights.delete(k);});s.coverFlights.set(k,job);return job;
}
function invalidateArticleCatalog(){if(!current)return;current.readerBytes.clear();current.covers.clear();for(const f of Object.values(current.feeds)){f.generation++;f.pages.clear();f.flights.clear();emit(f);}}
const readerKey=(scope,a,id)=>JSON.stringify([scope,a.articleId,a.articleRevision,id]);
function hasWarmReaderBytes(f,a){if(!f||!live(f))return false;for(const k of f.session.readerBytes.keys()){const v=JSON.parse(k);if(v[0]===f.scope&&v[1]===a.articleId&&v[2]===a.articleRevision&&f.session.readerBytes.peek(k))return true;}return false;}
function createWarmReaderHandle(f,a,e,metadata,isolated){
 if(!f||!live(f))return undefined;
 const generation=f.generation,store=isolated??f.session.readerBytes,allowed=new Set(e.mediaIds),proof=new Map();
 if(typeof a.coverMediaId==='string'&&/^[a-f0-9]{64}$/.test(a.coverMediaId))allowed.add(a.coverMediaId);
 const format=m=>m==='jpg'?'jpeg':String(m).replace(/^image\//,'');
 if(Array.isArray(metadata)&&metadata.length<=21){
  for(const m of metadata){if(!m||!allowed.has(m.assetId)||!Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>2097152||!['png','jpeg','webp','gif'].includes(format(m.format))||proof.has(m.assetId)){proof.clear();break;}proof.set(m.assetId,m);}
  if(proof.size!==allowed.size)proof.clear();
 }
 const valid=()=>live(f),warmValid=()=>valid()&&f.generation===generation;
 const counters={hit:0,expired:0,notRetained:0,missingProof:0,metadataMismatch:0,scopeInvalid:0,admissionSkipped:0};
 const getBinary=id=>{
  if(!warmValid()||!allowed.has(id)){counters.scopeInvalid++;return undefined;}
  const m=proof.get(id);if(!m){counters.missingProof++;return undefined;}
  const k=readerKey(f.scope,a,id),found=store.inspect(k);
  if(found.state==='expired'){counters.expired++;return undefined;}
  if(!found.entry){counters.notRetained++;return undefined;}
  const v=found.entry.value;
  if(!validBinary(v)||v.data.byteLength!==m.bytes||v.format!==format(m.format)){counters.metadataMismatch++;store.delete(k);return undefined;}
  store.get(k);counters.hit++;return v;
 };
 return {valid,getBinary,get(id){const v=getBinary(id);return v?toDataUrl(v):undefined;},put(id,value){
  if(!warmValid()||!allowed.has(id))return;
  const v=validBinary(value)?value:fromDataUrl(value);if(!v)return;
  // Preserve this article's retained bytes. Misses may evict other articles,
  // but never displace its own earlier images during a sequential reopen.
  const key=readerKey(f.scope,a,id),canEvict=k=>{const [scope,article,revision]=JSON.parse(k);return scope!==f.scope||article!==a.articleId||revision!==a.articleRevision;};
  if(!store.putProtected(key,v,v.data.byteLength,canEvict))counters.admissionSkipped++;
 },drop(id){if(warmValid())store.delete(readerKey(f.scope,a,id));},diagnostics:()=>({...counters})};
}
function createWarmReaderProbe(f){
 if(!f||!live(f))return null;
 const generation=f.generation,store=createBoundedMemoryStore({maxEntries:48,maxBytes:24*1024*1024,ttlMs:60000});let closed=false;
 const valid=()=>!closed&&live(f)&&generation===f.generation;
 return {valid,handle(a,e,m){if(!valid())throw Error('READER_SCOPE_CHANGED');const h=createWarmReaderHandle(f,a,e,m,store);return {valid:()=>valid()&&h.valid(),get:id=>valid()?h.get(id):undefined,getBinary:id=>valid()?h.getBinary(id):undefined,put:(id,b)=>{if(valid())h.put(id,b);},drop:id=>{if(valid())h.drop(id);},diagnostics:()=>h.diagnostics()};},stats:()=>store.stats(),close(){closed=true;store.clear();}};
}
module.exports={hasWarmReaderBytes,createWarmReaderHandle,createWarmReaderProbe,PAGE_SIZE,DEBOUNCE_MS,normalize,setArticleCatalogScope,getCatalogFeed,subscribeStats,startStats,retryStats,cachedPage,loadCatalogPage,peekCatalogCover,forgetCatalogCover,loadCatalogCover,invalidateArticleCatalog};
