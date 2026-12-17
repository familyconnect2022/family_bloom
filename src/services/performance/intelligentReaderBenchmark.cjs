'use strict';
const {reading}=require('./reading.cjs');
// Real authenticated family reader with an isolated RAM cache; no production mutations.
const {selectBenchmarkArticle,runBoundedDemand}=require('../../media/articleReaderPolicy.cjs');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
async function runIntelligentReaderBenchmark({onFixture,request,validArticle,photos,makeReader,makeProbe,decode,guard,compareConcurrency=false,reverseOrder=false,progress=()=>{},clock=()=>globalThis.performance?.now?.()??Date.now()}){
 const cases=[],id='G2.3B-FAMILY-COLD-WARM',started=clock(),elapsed=t=>Math.max(0,Math.round(clock()-t));
 const check=()=>{if(!guard())throw Error('SCOPE_CHANGED');};
 let probe=makeProbe(),metrics={};
 const record=(status,reason)=>cases.push({id,status,durationMs:elapsed(started),metrics,...(reason?{reason}:{})});
 const fence=()=>{check();if(!probe?.valid())throw Error('READER_SCOPE_CHANGED');};
 const read=async body=>{fence();if(!['listArticles','readArticle','readArticleMedia'].includes(body.action))throw Error('READ_ONLY');const r=await request(body);fence();return r;};
 const open=async(a,warm=false)=>{
  const r=await read({action:'readArticle',articleId:a.articleId,expectedArticleRevision:a.articleRevision,...(warm?{includeMediaMetadata:true}:{})}),e=r.envelope;
  if(!validArticle(r.article)||!r.article.visible||r.article.articleId!==a.articleId||r.article.articleRevision!==a.articleRevision||!e||typeof e.title!=='string'||e.contentJson?.type!=='doc'||!Array.isArray(e.mediaIds)||e.mediaIds.length>21||!e.mediaIds.every(hex))throw Error('INVALID_ARTICLE');
  let count=0;const visit=(n,d)=>{if(!n||typeof n.type!=='string'||d>64||++count>5000||n.content!==undefined&&!Array.isArray(n.content))throw Error('INVALID_ARTICLE');n.content?.forEach(c=>visit(c,d+1));};visit(e.contentJson,0);
  const pictures=photos(e.contentJson),ids=[...new Set(pictures.map(p=>p.mediaId))];if(ids.length>20||ids.some(x=>!hex(x)||!e.mediaIds.includes(x)))throw Error('INVALID_ARTICLE');
  return {article:r.article,envelope:e,ids,pictureCount:pictures.length,metadata:r.mediaMetadata};
 };
 try{
  check();
  if(!probe)record('BLOCKED','CATALOG_SCOPE_UNAVAILABLE');
  else{
   progress(id+' selection');const selection=clock(),list=await read({action:'listArticles',limit:15,includeMediaCountHint:true});
   if(!Array.isArray(list.articles)||list.articles.length>30||!list.articles.every(validArticle))throw Error('INVALID_LIST');
   const {chosen,inspected,selectionPolicy}=reading.requested()?await reading.select(list.articles.filter(a=>a.visible).slice(0,15),open):await selectBenchmarkArticle(list.articles.filter(a=>a.visible).slice(0,15),open,20);
   metrics={inspected,selectionPolicy,selectionMs:elapsed(selection),imageCount:chosen?.ids.length??0,initialDemand:3,networkPolicy:'fresh authenticated requests; isolated compact binary RAM cache; simulated demand; native Image onLoad'};
   if(!chosen?.ids.length)record('BLOCKED','NO_IMAGE_FIXTURE');
   else{
    fence();onFixture?.({articleId:chosen.article.articleId,articleRevision:chosen.article.articleRevision});
    const pass=async(warm,limit=2)=>{
     progress(id+(warm?' warm':' cold'));const start=clock(),v=await open(chosen.article,warm),articleMs=elapsed(start);
     if(JSON.stringify(v.ids)!==JSON.stringify(chosen.ids))throw Error('ARTICLE_CHANGED');
     if(warm&&!Array.isArray(v.metadata))throw Error('MEDIA_METADATA_UNAVAILABLE');
     let mediaRequests=0,duplicateRequests=0,readCount=0,probeCount=0,firstDecodedMs=null,priorityDecodedMs=null;
     const requested=new Set(),handle=probe.handle(v.article,v.envelope,v.metadata);let binaryResponses=0,jsonResponses=0;
     const load=makeReader(async body=>{fence();if(body.action!=='readArticleMedia'||body.articleId!==v.article.articleId||body.expectedArticleRevision!==v.article.articleRevision||!v.ids.includes(body.assetId))throw Error('READ_ONLY');mediaRequests++;if(requested.has(body.assetId))duplicateRequests++;requested.add(body.assetId);const r=await read(body);if(r.imageBytes?.data instanceof Uint8Array)binaryResponses++;else if(typeof r.dataUrl==='string')jsonResponses++;return r;},v.article.articleId,v.article.articleRevision,handle,limit);
     let duplicateShared=false;const acquireTimes=[],decodeTimes=[];
    const leadingDecodedMs=v.ids.slice(0,3).map(()=>null);
    const image=async assetId=>{fence();let src;try{const t=clock();src=await load(assetId);acquireTimes.push(elapsed(t));fence();readCount++;}catch{fence();return null;}try{const t=clock();await decode(src);decodeTimes.push(elapsed(t));fence();probeCount++;if(firstDecodedMs===null)firstDecodedMs=elapsed(start);const position=v.ids.indexOf(assetId);
     if(position>=0&&position<3)leadingDecodedMs[position]=elapsed(start);
     if(position===0)priorityDecodedMs=leadingDecodedMs[0];}catch{fence();}return src;};
     try{
      const first=v.ids.slice(0,3),jobs=first.map(image),duplicate=load(first[0],false,1);
      const outcomes=await Promise.allSettled([...jobs,duplicate]);fence();
      duplicateShared=outcomes[0].status==='fulfilled'&&typeof outcomes[0].value==='string'&&outcomes[first.length].status==='fulfilled'&&outcomes[0].value===outcomes[first.length].value;
      const initialMediaRequests=mediaRequests,initialReadyMs=elapsed(start);
      // Bounded native decode work as well as network work.
      await runBoundedDemand(v.ids.slice(3),limit,image);fence();
      const result={demandLimit:limit,articleMs,initialReadyMs,firstDecodedMs,priorityDecodedMs,leadingDecodedMs,endToEndMs:elapsed(start),phaseTiming:{acquireMs:acquireTimes,decodeProbeMs:decodeTimes,nativeConversion:load.conversionStats?.()??null,semantics:'per-image elapsed; overlaps across tasks; native probe includes mount and onLoad'},mediaRequests,totalApiCalls:mediaRequests+1,initialMediaRequests,duplicateRequests,duplicateShared,readCount,probeCount,binaryResponses,jsonResponses,cache:probe.stats(),cacheDiagnostics:handle.diagnostics(),reader:load.stats()};
      load.close();return {...result,afterCloseReader:load.stats()};
     }finally{load.close();}
    };
    // Counterbalance across runs without doubling private media traffic.
    const reversed=compareConcurrency&&reverseOrder;
    const firstLimit=reversed?3:2,secondLimit=reversed?2:3;
    metrics.cold=await pass(false,firstLimit);metrics.warm=await pass(true,firstLimit);
    const c=metrics.cold,w=metrics.warm;metrics.warmMediaRequestsAvoided=c.mediaRequests-w.mediaRequests;metrics.warmCacheHits=w.cacheDiagnostics.hit;metrics.optimizationTarget={allWarmHits:w.cacheDiagnostics.hit===chosen.ids.length,zeroWarmMediaRequests:w.mediaRequests===0,allColdResponsesBinary:c.binaryResponses===chosen.ids.length,withinBudget:c.cache.bytes<=24*1024*1024&&w.cache.bytes<=24*1024*1024};
    const safe=[c,w].every(x=>x.readCount===chosen.ids.length&&x.probeCount===chosen.ids.length&&x.afterCloseReader.entries===0&&x.afterCloseReader.queued===0&&x.duplicateRequests===0&&x.duplicateShared);
    record(safe?'MEASURED':'FAIL',!safe?'READER_OR_NATIVE_PROBE_FAILED':chosen.ids.length<20?'PARTIAL_FIXTURE_UNDER_20_IMAGES':undefined);
    if(compareConcurrency&&safe){
     // Independent reader and cache on exactly the same authorized revision.
     // One pair per run. The per-pass demandLimit identifies the measured limit.
     const comparisonStart=clock(),comparison={order:reversed?'3-then-2':'2-then-3',sampleCountPerLimit:1,imageCount:chosen.ids.length,referenceLimit:firstLimit,comparisonLimit:secondLimit};
     let status='FAIL',reason='COMPARISON_FAILED';
     try{
      probe.close();probe=makeProbe();fence();
      comparison.cold=await pass(false,secondLimit);comparison.warm=await pass(true,secondLimit);
      const x=comparison.cold,y=comparison.warm;
      const ok=[x,y].every(v=>v.readCount===chosen.ids.length&&v.probeCount===chosen.ids.length&&v.afterCloseReader.entries===0&&v.afterCloseReader.queued===0&&v.duplicateRequests===0&&v.duplicateShared);
      status=ok?'MEASURED':'FAIL';reason=ok?'SINGLE_PAIR_OBSERVATION':'READER_OR_NATIVE_PROBE_FAILED';
     }catch(e){check();if(['READER_SCOPE_CHANGED','MEDIA_METADATA_UNAVAILABLE','ARTICLE_CHANGED'].includes(e?.message)){status='BLOCKED';reason=e.message;}}
     cases.push({id:reversed?'G2.5-ANDROID-CONCURRENCY-2':'G2.5-ANDROID-CONCURRENCY-3',status,durationMs:elapsed(comparisonStart),metrics:comparison,reason});
    }
   }
  }
 }catch(e){check();record(['MEDIA_METADATA_UNAVAILABLE','READER_SCOPE_CHANGED'].includes(e?.message)?'BLOCKED':'FAIL',['MEDIA_METADATA_UNAVAILABLE','READER_SCOPE_CHANGED','ARTICLE_CHANGED','INVALID_ARTICLE','INVALID_LIST'].includes(e?.message)?e.message:'READ_OR_DECODE_FAILED');}
 finally{probe?.close();}
 check();cases.push({id:'G2.3B-COMMUNITY-COLD-WARM',status:'BLOCKED',durationMs:null,metrics:{},reason:'LEGACY_COMMUNITY_DEFERRED_BY_OWNER'});
 return {kind:'bloom-read-only-diagnostic',schemaVersion:1,mode:'live-read-only',limits:{articlePage:15,largeArticleMaxImages:20,initialDemand:3,cacheTtlMs:60000,cacheMaxBytes:24*1024*1024,cacheMaxEntries:48},cases,unmeasured:['actualViewportLoading','fullUiRender','ram','networkWireBytes','billedReadsWrites','articleMetadataSdkReadAttemptsWhenTraceUnavailable','mutation','authenticatedCrossPlatform']};
}
module.exports={runIntelligentReaderBenchmark};
