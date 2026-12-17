const test=require('node:test'),assert=require('node:assert/strict'),i=require('../../../src/services/performance/dataInspector.cjs');
test('off, fixed schema, discard old spans, exact attempts and outcomes',()=>{i.discard();assert.equal(i.span('apiAttempt','apiResponse','apiTransportError'),undefined);i.mark('imageCacheReuse');assert.equal(i.summary(),null);assert.equal(i.start('web','private-data'),false);assert(i.start('web','G1-T05'));const old=i.span('apiAttempt','apiResponse','apiTransportError');i.mark('imageCacheReuse');i.mark('secret token');i.mark('listenerStart');i.stop();old(true);assert.equal(i.report().counts.apiAttempt,1);assert.equal(i.report().counts.apiResponse,0);assert.equal(i.report().counts.imageCacheReuse,1);assert.equal(i.report().counts.listenerStart,undefined);assert(!JSON.stringify(i.report()).includes('secret token'));assert(i.start('android','G1-T06'));old(false);const done=i.span('apiAttempt','apiResponse','apiTransportError');done(true);done(false);i.mark('listenerAcquire');i.stop();assert.equal(i.report().counts.apiResponse,1);assert.equal(i.report().counts.apiTransportError,0);assert.equal(i.report().counts.listenerAcquire,1);i.discard();assert.equal(i.report(),null);});
test('bounded trace and accurate aggregate',()=>{i.start('web','G1-T05');for(let k=0;k<5010;k++)i.mark('imageCacheMiss');i.stop();const r=i.report();assert.equal(r.events.length,5000);assert.equal(r.counts.imageCacheMiss,5010);assert.equal(r.droppedEvents,10);assert(JSON.stringify(r).length<2*1024*1024);i.discard();});

test('schema 2 correlates concurrent attempts and exports only allowlisted detail',()=>{
 i.discard();assert.equal(i.beginApiAttempt('list','gateway'),undefined);assert(i.start('web','G1-T05B'));
 const a=i.beginApiAttempt('readArticleMedia','gateway'),b=i.beginApiAttempt('private-user-id','private-url');
 b.response(503);b.retry('auth-refresh');b.finish(false,'SECRET_PRIVATE_CODE');a.response(200);a.finish(true);a.finish(false,'NETWORK_ERROR');
 const c=i.beginApiAttempt('list','gateway');c.finish(false,'REQUEST_TIMEOUT',true);
 i.stop();const r=i.report();assert.equal(r.schemaVersion,2);assert.equal(r.counts.apiAttempt,3);assert.equal(r.counts.apiResponse,2);assert.equal(r.counts.apiCompleted,1);assert.equal(r.counts.apiFailed,2);assert.equal(r.counts.apiTransportError,1);assert.equal(r.counts.apiRetry,1);
 const first=r.events.filter(e=>e.attemptId===1);assert.deepEqual(first.map(e=>e.metric),['apiAttempt','apiResponse','apiCompleted']);assert(first.every(e=>e.action==='readArticleMedia'));assert.equal(first[1].httpStatus,200);assert(first[2].responseToCompletionMs>=0);
 assert(r.events.some(e=>e.attemptId===2&&e.errorCategory==='OTHER'));assert(r.events.some(e=>e.attemptId===3&&e.errorCategory==='ABORTED'));assert(!/private-user-id|private-url|SECRET_PRIVATE_CODE/.test(JSON.stringify(r)));
 assert.equal(i.guidedCases[0].id,'G1-T05A');assert.equal(i.guidedCases[1].id,'G1-T05B');i.discard();
});
test('late traced completion cannot enter a new run',()=>{i.start('android','G1-T07');const a=i.beginApiAttempt('list','gateway');i.stop();i.start('android','G1-T06');a.response(200);a.finish(true);i.stop();assert.equal(i.report().counts.apiResponse,0);assert.equal(i.report().counts.apiCompleted,0);i.discard();});

const {runReadOnlyDiagnostics}=require('../../../src/services/performance/readOnlyDiagnostics.cjs');
function autoFixture({empty=false,broken=false,cancel=false}={}){
 const article={articleId:'a'.repeat(64),articleRevision:1,visible:true,coverMediaId:'b'.repeat(64),title:'PRIVATE_TITLE'};
 const actions=[];let live=true,decoded=0,readers=0,clock=0;
 const options={
  request:async b=>{actions.push(b.action);if(b.action==='listArticles')return {articles:empty?[]:[article]};if(b.action==='list')return {drafts:[{title:'PRIVATE_DRAFT'}],cursor:null};
   if(b.action==='readArticle'){if(cancel)live=false;return {article,envelope:{contentJson:{type:'doc'}}};}
   if(b.action==='readArticleMedia'){if(broken)throw Error('PRIVATE_ERROR');return {dataUrl:'PRIVATE_IMAGE'};}throw Error('unexpected');},
  validArticle:a=>a===article,photos:()=>[{mediaId:'b'.repeat(64)},{mediaId:'c'.repeat(64)},{mediaId:'d'.repeat(64)},{mediaId:'e'.repeat(64)}],
  makeReader:(request,id,revision)=>{readers++;return async assetId=>(await request({action:'readArticleMedia',articleId:id,expectedArticleRevision:revision,assetId})).dataUrl;},
  decode:async()=>{decoded++;},guard:()=>live,clock:()=>++clock
 };
 return {options,actions,counts:()=>({decoded,readers})};
}
test('G1.5 one click runs six independent read sessions and exports numeric evidence only',async()=>{
 const f=autoFixture(),r=await runReadOnlyDiagnostics(f.options);
 assert.equal(f.actions.filter(a=>a==='readArticle').length,6);assert.equal(f.actions.filter(a=>a==='readArticleMedia').length,18);
 assert.deepEqual(f.counts(),{decoded:18,readers:6});assert.equal(r.cases.find(c=>c.id==='G1-T05B').metrics.cycles.length,5);
 assert.equal(r.cases.find(c=>c.id==='G1-T05A').metrics.totalImages,4);
 assert.equal(r.cases.find(c=>c.id==='AW-T06').status,'BLOCKED');
 assert(!/PRIVATE_|aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.test(JSON.stringify(r)));
 assert(f.actions.every(a=>['listArticles','readArticle','readArticleMedia','list'].includes(a)));
});
test('G1.5 missing fixture and failed images never appear as measured success',async()=>{
 const e=autoFixture({empty:true}),a=await runReadOnlyDiagnostics(e.options);
 assert.equal(a.cases.find(c=>c.id==='G1-T05A').status,'BLOCKED');assert.equal(e.actions.includes('readArticle'),false);
 const b=await runReadOnlyDiagnostics(autoFixture({broken:true}).options);
 assert.equal(b.cases.find(c=>c.id==='G1-T05A').status,'FAIL');assert.equal(b.cases.find(c=>c.id==='G1-T05B').status,'BLOCKED');
 assert(!JSON.stringify(b).includes('PRIVATE_ERROR'));
});
test('G1.5 scope changes stop reads and prevent report export',async()=>{
 const f=autoFixture({cancel:true});await assert.rejects(runReadOnlyDiagnostics(f.options),/SCOPE_CHANGED/);assert.deepEqual(f.actions,['listArticles','readArticle']);
});

test('G1.5.1 probe failure preserves media reads and continues all five reopens',async()=>{
 const f=autoFixture();f.options.decode=async()=>{throw Error('PRIVATE_NATIVE_ERROR');};
 const r=await runReadOnlyDiagnostics(f.options),first=r.cases.find(c=>c.id==='G1-T05A'),repeat=r.cases.find(c=>c.id==='G1-T05B');
 assert.equal(first.status,'FAIL');assert.equal(first.reason,'IMAGE_PROBE_FAILED');assert.equal(first.metrics.readCount,3);assert.equal(first.metrics.probeCount,0);
 assert(first.metrics.mediaReadMs>=0);assert.equal(repeat.status,'FAIL');assert.equal(repeat.metrics.cycles.length,5);
 assert.equal(f.actions.filter(a=>a==='readArticleMedia').length,18);assert(!JSON.stringify(r).includes('PRIVATE_NATIVE_ERROR'));
});

const {runIntelligentReaderBenchmark}=require('../../../src/services/performance/intelligentReaderBenchmark.cjs');
const catalog=require('../../../src/features/learning/articleCatalogSession.cjs');
const {createArticleReaderCache}=require('../../../src/features/learning/articleReaderCache.cjs');
test('G2.3B native benchmark uses real isolated warm policy, fresh metadata, bounded reads and private output',async()=>{
 const ids=Array.from({length:20},(_,i)=>i.toString(16).padStart(64,'0')),article={articleId:'a'.repeat(64),articleRevision:1,visible:true,coverMediaId:null,title:'PRIVATE_TITLE'},envelope={title:article.title,mediaIds:ids,contentJson:{type:'doc'}},metadata=ids.map(assetId=>({assetId,bytes:3,format:'png'}));let media=0,meta=0,probes=0;
 catalog.setArticleCatalogScope('test','house','test');const f=catalog.getCatalogFeed('test','house','family');
 try{const r=await runIntelligentReaderBenchmark({request:async b=>{if(b.action==='listArticles')return {articles:[article]};if(b.action==='readArticle'){if(b.includeMediaMetadata)meta++;return {article,envelope,...(b.includeMediaMetadata?{mediaMetadata:metadata}:{})};}if(b.action==='readArticleMedia'){media++;return {dataUrl:'data:image/png;base64,AAAA'};}throw Error('unexpected');},validArticle:a=>a===article,photos:()=>ids.map(mediaId=>({mediaId})),makeProbe:()=>catalog.createWarmReaderProbe(f),makeReader:(req,id,revision,warm)=>createArticleReaderCache(req,id,revision,{warm}),decode:async()=>{probes++;},guard:()=>true});
 const c=r.cases[0];assert.equal(c.status,'MEASURED');assert.equal(media,20);assert.equal(meta,1);assert.equal(probes,40);assert.equal(c.metrics.cold.mediaRequests,20);assert.equal(c.metrics.warm.mediaRequests,0);assert.equal(c.metrics.warm.afterCloseReader.entries,0);assert(!catalog.hasWarmReaderBytes(f,article));assert(!JSON.stringify(r).includes('PRIVATE_TITLE'));assert.equal(r.cases[1].status,'BLOCKED');
 }finally{catalog.setArticleCatalogScope(null,null);}
});

test('G2.3D Android trace measures binary transport and article metadata separately; no payloads',()=>{
 i.discard();assert(i.start('android','G1-T05A'));
 const sample={v:1,totalMs:40,phases:Object.fromEntries(['firebaseVerify','membershipInitial','membershipFinal','articleGet','revisionRead','articleMediaMetadataBatch','service'].map(k=>[k,{calls:1,ms:2}])),counts:{documentGetAttempts:7,queryGetAttempts:1,queryDocsReturned:2,batchGetAttempts:1,batchDocsRequested:18},secret:'PRIVATE'};
 const a=i.beginApiAttempt('readArticle','gateway');a.response(200);a.serverTiming(JSON.stringify(sample));a.finish(true);
 const m=i.beginApiAttempt('readArticleMedia','gateway');m.response(200);m.mediaTransport('binary',1,2,undefined,123);m.serverTiming(JSON.stringify({...sample,phases:{...sample.phases,...Object.fromEntries(['revisionVerify','assetMetadataGet','cloudinaryDownload','integrityCheck'].map(k=>[k,{calls:1,ms:2}]))}}));m.finish(true);
 const d=i.beginApiAttempt('publishArticle','gateway');d.response(200);d.serverTiming(JSON.stringify(sample));d.finish(true);
 i.stop();const r=i.report();assert.equal(r.articleServerCoverage.status,'MEASURED');assert.equal(r.serverCoverage.status,'MEASURED');assert.equal(r.events.find(x=>x.metric==='apiCompleted'&&x.action==='readArticleMedia').decodedBodyBytes,123);assert(!JSON.stringify(r).includes('PRIVATE'));assert(!r.events.find(x=>x.metric==='apiCompleted'&&x.action==='publishArticle').serverTiming);i.discard();
});

for(const reverseOrder of [false,true])test('G2.5 comparison uses separate authorized caches without modifying production concurrency, reverse='+reverseOrder,async()=>{
 const c=require('../../../src/features/learning/articleCatalogSession.cjs'),{createArticleReaderCache}=require('../../../src/features/learning/articleReaderCache.cjs');
 const ids=Array.from({length:6},(_,i)=>i.toString(16).padStart(64,'0')),article={articleId:'a'.repeat(64),articleRevision:1,visible:true,coverMediaId:null,mediaCountHint:6},envelope={title:'fixture',contentJson:{type:'doc'},mediaIds:ids},metadata=ids.map(assetId=>({assetId,bytes:3,format:'png'}));let calls=0;const limits=[],probes=[];
 c.setArticleCatalogScope('u','f','g25-comparison');try{
 const f=c.getCatalogFeed('u','f','family');const result=await runIntelligentReaderBenchmark({compareConcurrency:true,reverseOrder,request:async b=>{if(b.action==='listArticles')return {articles:[article]};if(b.action==='readArticle')return {article,envelope,...(b.includeMediaMetadata?{mediaMetadata:metadata}:{})};calls++;return {imageBytes:{format:'png',data:Uint8Array.of(1,2,3)}};},validArticle:a=>a===article,photos:()=>ids.map(mediaId=>({mediaId})),makeProbe:()=>{const p=c.createWarmReaderProbe(f);probes.push(p);return p;},makeReader:(req,id,rev,warm,limit)=>{limits.push(limit);return createArticleReaderCache(req,id,rev,{warm,limit});},decode:async()=>{},guard:()=>true});
 assert.deepEqual(limits,reverseOrder?[3,3,2,2]:[2,2,3,3]);assert.equal(calls,12);assert.equal(result.cases[0].metrics.warm.mediaRequests,0);const comparison=result.cases.find(x=>x.id===(reverseOrder?'G2.5-ANDROID-CONCURRENCY-2':'G2.5-ANDROID-CONCURRENCY-3'));assert.equal(comparison.status,'MEASURED');assert.equal(comparison.metrics.order,reverseOrder?'3-then-2':'2-then-3');assert.equal(comparison.metrics.cold.mediaRequests,6);assert.equal(comparison.metrics.warm.mediaRequests,0);assert(probes.every(p=>!p.valid()&&p.stats().bytes===0));assert(!JSON.stringify(result).includes(ids[0]));
 }finally{c.setArticleCatalogScope(null,null);}
});
