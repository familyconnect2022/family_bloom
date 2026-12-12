'use strict';
// Bounded read-only baseline: production adapters, not UI or mutation acceptance.
const allowed=new Set(['listArticles','readArticle','readArticleMedia','list']);
async function runReadOnlyDiagnostics({request,validArticle,photos,makeReader,decode,guard,progress=()=>{},clock=()=>globalThis.performance?.now?.()??Date.now()}){
 const cases=[];let article=null,expected=null;
 const elapsed=t=>Math.max(0,Math.round(clock()-t));
 const check=()=>{if(!guard())throw Error('SCOPE_CHANGED');};
 const read=async body=>{check();if(!allowed.has(body.action))throw Error('READ_ONLY');const v=await request(body);check();return v;};
 const record=async(id,work)=>{
  check();progress(id);const t=clock();
  try{const v=await work();check();cases.push({id,status:v.status||'MEASURED',durationMs:elapsed(t),metrics:v.metrics||{},...(v.reason?{reason:v.reason}:{})});}
  catch{check();cases.push({id,status:'FAIL',durationMs:elapsed(t),metrics:{},reason:'READ_OR_DECODE_FAILED'});}
 };
 await record('G1-LIST',async()=>{
  const v=await read({action:'listArticles',limit:15});
  if(!Array.isArray(v?.articles)||v.articles.length>30||!v.articles.every(validArticle))throw Error('INVALID_RESPONSE');
  const rows=v.articles.filter(a=>a.visible);
  article=rows.find(a=>a.coverMediaId)||rows[0]||null;
  return {metrics:{articleCount:v.articles.length,visibleCount:rows.length}};
 });
 const open=async()=>{
  const t=clock(),v=await read({action:'readArticle',articleId:article.articleId,expectedArticleRevision:article.articleRevision});
  if(!validArticle(v?.article)||!v.article.visible||v.article.articleId!==article.articleId||v.article.articleRevision!==article.articleRevision||v.envelope?.contentJson?.type!=='doc')throw Error('INVALID_RESPONSE');
  const articleMs=elapsed(t),ids=[...new Set(photos(v.envelope.contentJson).map(p=>p.mediaId))];
  if(ids.length>20||ids.some(x=>typeof x!=='string'||!/^[a-f0-9]{64}$/.test(x)))throw Error('INVALID_RESPONSE');
  const selected=ids.slice(0,3);
  if(expected===null)expected=selected;else if(expected.join(',')!==selected.join(','))throw Error('REVISION_CHANGED');
  const load=makeReader(read,article.articleId,article.articleRevision),imageStart=clock();
  // Separate successful reads from native/browser image probe outcomes. No raw errors or IDs.
  const outcomes=await Promise.all(selected.map(async id=>{
   const started=clock();let uri;
   try{check();uri=await load(id);check();}catch{check();return {readMs:elapsed(started),readReadyAt:null,probeMs:null,readOk:false,probeOk:false};}
   const readMs=elapsed(started),readReadyAt=elapsed(imageStart),probeStart=clock();
   try{await decode(uri);check();return {readMs,readReadyAt,probeMs:elapsed(probeStart),readOk:true,probeOk:true};}
   catch{check();return {readMs,readReadyAt,probeMs:elapsed(probeStart),readOk:true,probeOk:false};}
  })).finally(()=>load.close?.());
  check();
  const readCount=outcomes.filter(x=>x.readOk).length,probeCount=outcomes.filter(x=>x.probeOk).length;
  return {articleMs,mediaMs:selected.length?elapsed(imageStart):null,mediaReadMs:selected.length&&readCount===selected.length?Math.max(...outcomes.map(x=>x.readReadyAt)):null,openMs:elapsed(t),imageCount:selected.length,totalImages:ids.length,readCount,probeCount,images:outcomes};
 };
 const imageFailure=m=>m.readCount!==m.imageCount?'IMAGE_READ_FAILED':m.probeCount!==m.imageCount?'IMAGE_PROBE_FAILED':null;
 let first=null;
 await record('G1-T05A',async()=>{if(!article)return {status:'BLOCKED',reason:'NO_VISIBLE_ARTICLE'};first=await open();const reason=imageFailure(first);return {metrics:first,...(reason?{status:'FAIL',reason}:{})};});
 await record('G1-T05B',async()=>{
  if(!first||first.readCount!==first.imageCount)return {status:'BLOCKED',reason:'FIRST_OPEN_UNAVAILABLE'};
  const cycles=[];for(let i=0;i<5;i++){check();progress('G1-T05B '+(i+1)+'/5');cycles.push(await open());}
  const reason=cycles.some(m=>imageFailure(m)==='IMAGE_READ_FAILED')?'IMAGE_READ_FAILED':cycles.some(imageFailure)?'IMAGE_PROBE_FAILED':null;
  return {metrics:{cycles},...(reason?{status:'FAIL',reason}:{})};
 });
 await record('G1-DRAFT-LIST',async()=>{
  const v=await read({action:'list'});if(!Array.isArray(v?.drafts)||v.drafts.length>30)throw Error('INVALID_RESPONSE');
  return {metrics:{draftCount:v.drafts.length,hasNextPage:!!v.cursor}};
 });
 for(const id of ['AW-T01','AW-T02','AW-T03','AW-T04','AW-T06','AW-T07-LOCAL','AW-T07','AW-T08','AW-T09','AW-T10','AW-T11','AW-01'])cases.push({id,status:'BLOCKED',durationMs:null,metrics:{},reason:'ISOLATED_RUNTIME_OR_UI_DRIVER_REQUIRED'});
 check();return {kind:'bloom-read-only-diagnostic',schemaVersion:1,mode:'live-read-only',limits:{reopens:5,maxImagesPerOpen:3,articlePage:15,draftPages:1},cases,unmeasured:['fullUiRender','coldProcessStartup','memory','networkWireBytes','mutation','authenticatedCrossPlatform']};
}
module.exports={runReadOnlyDiagnostics};
