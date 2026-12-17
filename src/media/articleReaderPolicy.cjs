'use strict';
// Shared AW policy; platform-specific bytes and display are supplied by adapters.
const VIEWPORT_MARGIN=240,MAX_IMAGE_BYTES=2097152;
const format=v=>typeof v==='string'?v.replace(/^image\//,'').replace(/^jpg$/,'jpeg'):'';
const validFormat=v=>['png','jpeg','webp','gif'].includes(v);
const key=(scope,a,id)=>JSON.stringify([scope,a.articleId,a.articleRevision,id]);
function createWarmPolicy({store,scope,article,mediaIds,metadata,valid,warmValid,describe}){
 const allowed=new Set(mediaIds),proof=new Map();if(typeof article.coverMediaId==='string'&&/^[a-f0-9]{64}$/.test(article.coverMediaId))allowed.add(article.coverMediaId);
 if(Array.isArray(metadata)&&metadata.length<=21){for(const m of metadata){if(!m||!allowed.has(m.assetId)||!Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>MAX_IMAGE_BYTES||!validFormat(format(m.format))||proof.has(m.assetId)){proof.clear();break;}proof.set(m.assetId,m);}if(proof.size!==allowed.size)proof.clear();}
 const counts={hit:0,expired:0,notRetained:0,missingProof:0,metadataMismatch:0,scopeInvalid:0,admissionSkipped:0};
 const leading=new Set(mediaIds.slice(0,3));
 // Leading demand runs independently. Keep pairing available for subsequent small images.
 return {valid,independentLeading:true,isLeading:id=>leading.has(id),sizeOf:id=>warmValid()?proof.get(id)?.bytes??null:null,get(id){
  if(!warmValid()||!allowed.has(id)){counts.scopeInvalid++;return undefined;}
  const m=proof.get(id);if(!m){counts.missingProof++;return undefined;}
  const k=key(scope,article,id),found=store.inspect(k);
  if(found.state==='expired'){counts.expired++;return undefined;}
  if(!found.entry){counts.notRetained++;return undefined;}
  const info=describe(found.entry.value);if(!info||info.bytes!==m.bytes||format(info.format)!==format(m.format)){// Reject this proof, without evicting bytes that another valid proof may still use.
   counts.metadataMismatch++;return undefined;}
  store.get(k);counts.hit++;return found.entry.value;
 },put(id,value){
  if(!warmValid()||!allowed.has(id))return;
  const info=describe(value);if(!info||!Number.isSafeInteger(info.bytes)||info.bytes<1||info.bytes>MAX_IMAGE_BYTES||!validFormat(format(info.format)))return;
  if(!store.putProtected(key(scope,article,id),value,info.bytes,k=>{const v=JSON.parse(k);return v[0]!==scope||v[1]!==article.articleId||v[2]!==article.articleRevision;}))counts.admissionSkipped++;
 },drop(id){if(warmValid())store.delete(key(scope,article,id));},diagnostics:()=>({...counts})};
}
function createMediaScheduler({limit,live,maxQueued=32}){
 if(!Number.isSafeInteger(limit)||limit<1||limit>4||typeof live!=='function')throw Error('MEDIA_SCHEDULER_CONFIG');
 let active=0,highStreak=0;const waiting=[],fail=()=>Error('READER_SCOPE_CHANGED');
 // A subscription lives only while the exact reader job is queued.
 // Multiple picture instances may share one request.
 const detach=job=>{for(const stop of job.stops||[])stop();};
 function watch(turn,assetId,observe){
  const job=waiting.find(j=>j.turn===turn&&j.assetId===assetId);
  if(!job)return ()=>{};
  const stops=job.stops??=new Set();
  let visible=false,closed=false,release;
  const stop=()=>{
   if(closed)return;
   closed=true;stops.delete(stop);
   if(visible)job.visible--;
   try{release?.();}catch{}
  };
  stops.add(stop);
  try{
   release=observe(next=>{
    if(closed||visible===!!next)return;
    visible=!!next;job.visible=(job.visible||0)+(visible?1:-1);
   });
  }catch{stop();}
  return stop;
 }
 const rank=j=>j.priority===3?3:j.visible?2:j.priority===1?1:0;
 const drain=()=>{while(active<limit&&waiting.length){
  // FIFO within each class. After three priority starts serve the oldest job.
  let index=0;
  if(highStreak<3)for(let i=1;i<waiting.length;i++)if(rank(waiting[i])>rank(waiting[index]))index=i;
  const job=waiting.splice(index,1)[0],level=rank(job),visible=!!job.visible;
  detach(job);
  if(!live(job.turn)){job.reject(fail());continue;}
  highStreak=level>0&&highStreak<3?highStreak+1:0;active++;
  void Promise.resolve().then(()=>{if(!live(job.turn))throw fail();return job.work({visible,level,advanced:index>0});}).then(job.resolve,job.reject).finally(()=>{active--;drain();});
 }};
 return {schedule(turn,assetId,priority,work){return new Promise((resolve,reject)=>{if(!live(turn)){reject(fail());return;}if(waiting.length>=maxQueued){reject(Error('MEDIA_QUEUE_FULL'));return;}waiting.push({turn,assetId,priority,work,resolve,reject});drain();});},watch,promote(turn,assetId,level=1){const j=waiting.find(j=>j.turn===turn&&j.assetId===assetId);if(j)j.priority=Math.max(j.priority,level);},cancel(){for(const j of waiting.splice(0)){detach(j);j.reject(fail());}highStreak=0;},drain,stats:()=>({active,queued:waiting.length})};
}
function nearViewport(r,v,margin=VIEWPORT_MARGIN){return !!r&&!!v&&[r.x,r.y,r.width,r.height,v.x,v.y,v.width,v.height,margin].every(Number.isFinite)&&r.width>0&&r.height>0&&v.width>0&&v.height>0&&r.x<v.x+v.width&&r.x+r.width>v.x&&r.y<v.y+v.height+margin&&r.y+r.height>v.y-margin;}
// Diagnostic only: validated count hints are upper bounds, not authorization.
async function selectBenchmarkArticle(rows,open,max=20){
 const hinted=rows.length>0&&rows.every(a=>Number.isSafeInteger(a.mediaCountHint)&&a.mediaCountHint>=0&&a.mediaCountHint<=21);
 const ordered=hinted?[...rows].sort((a,b)=>b.mediaCountHint-a.mediaCountHint):rows;
 let chosen=null,inspected=0;
 for(const a of ordered){if(chosen&&hinted&&a.mediaCountHint<chosen.ids.length)break;const v=await open(a);inspected++;if(!chosen||v.ids.length>chosen.ids.length)chosen=v;if(chosen.ids.length===max)break;}
 return {chosen,inspected,selectionPolicy:hinted?'authorized-count-upper-bound':'legacy-scan'};
}
// Keep a bounded number of active demand tasks, without pair barriers.
async function runBoundedDemand(items,limit,work){
 if(!Number.isSafeInteger(limit)||limit<1||limit>4)throw Error('MEDIA_DEMAND_CONFIG');
 let next=0,failed=false,firstError;
 const worker=async()=>{while(!failed&&next<items.length){const item=items[next++];try{await work(item);}catch(e){if(!failed){failed=true;firstError=e;}}}};
 await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));if(failed)throw firstError;
}
module.exports={selectBenchmarkArticle,runBoundedDemand,VIEWPORT_MARGIN,MAX_IMAGE_BYTES,createWarmPolicy,createMediaScheduler,nearViewport};
