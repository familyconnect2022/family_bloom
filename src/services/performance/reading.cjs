'use strict';
// Ephemeral developer session. Only anonymous ordinals and relative times leave this module.
const named=a=>a.title?.trim()==='BLOOM TEST C24';
const same=(a,b)=>!!a&&!!b&&a.articleId===b.articleId&&a.articleRevision===b.articleRevision;
function createReading(clock=()=>globalThis.performance?.now?.()??Date.now()){
 let scope=null,mode='idle',timer,target,pending,current,reason,manual=[],automatic=[],matched=false;
 const listeners=new Set(),owners=new WeakMap();
 const notify=()=>listeners.forEach(fn=>fn());
 function reset(){
  current?.finish();clearTimeout(timer);current=pending=target=reason=null;manual=[];automatic=[];matched=false;mode='idle';notify();
 }
 function bind(next){if(scope!==next){scope=next;reset();}}
 function start(auto=false,pace=false){
  if(!scope)return;
  reset();mode=auto?(pace?'paced':'named'):'recording';
  if(!auto)timer=setTimeout(()=>stop('TIME_LIMIT'),600000);
  notify();
 }
 function stop(why='USER'){
  if(mode!=='recording')return;
  current?.finish();clearTimeout(timer);pending=null;reason=why;mode=target?'saved':'empty';notify();
 }
 function begin(a,auto=false){
  if(!scope||!a)return;
  if(auto?(!matched||!same(a,target)):mode!=='recording')return;
  if(!auto&&target&&!same(a,target))return;
  pending={id:a.articleId,revision:a.articleRevision,at:clock(),auto};
 }
 function mount(load,a,photos){
  const p=pending;
  if(!p||a.articleId!==p.id||a.articleRevision!==p.revision||(!p.auto&&!named(a))||photos.length!==18)return;
  const passes=p.auto?automatic:manual;
  if(passes.length>=6)return;
  target={articleId:a.articleId,articleRevision:a.articleRevision};
  const elapsed=()=>Math.max(0,Math.round(clock()-p.at));
  const rows=photos.map((_,i)=>({index:i+1,firstVisibleMs:null,loadedMs:null,visits:0,readyOnEntry:null,visibleWaitMs:0}));
  const visible=new Map(),bytes=new Map(),used=new Set();
  const pass={openMs:elapsed(),pictures:rows.length,images:rows,firstImageMs:null,viewerOpens:0,cacheHits:0,readerFetches:0};
  const id=i=>photos[i]?.mediaId;
  const settle=(r,t)=>{if(visible.has(r)&&r.loadedMs===null)r.visibleWaitMs+=Math.max(0,t-visible.get(r));};
  const stops=new Set();
  const owner={
   watch(i,observe){
    const r=rows[i];if(!r)return;
    const stop=observe(on=>{
     if(current!==owner||visible.has(r)===on)return;
     const t=elapsed();
     if(on){used.add(id(i));visible.set(r,t);r.visits++;
      if(r.firstVisibleMs===null){r.firstVisibleMs=t;r.readyOnEntry=r.loadedMs!==null;}
     }else{settle(r,t);visible.delete(r);}
    });
    stops.add(stop);return ()=>{if(stops.delete(stop))stop();};
   },
   loaded(i){const r=rows[i];if(!r||r.loadedMs!==null)return;
    const t=elapsed();settle(r,t);r.loadedMs=t;pass.firstImageMs??=t;
   },
   viewer(i){pass.viewerOpens++;used.add(id(i));},
   hit(){pass.cacheHits++;},
   fetch(){pass.readerFetches++;},
   bytes(key,n){if(Number.isFinite(n))bytes.set(key,(bytes.get(key)||0)+n);},
   finish(){
    if(current!==owner)return;
    current=null;owners.delete(load);for(const stop of stops)stop();stops.clear();
    const t=elapsed();for(const r of visible.keys())settle(r,t);
    const seen=rows.filter(r=>r.visits);
    Object.assign(pass,{durationMs:t,visible:seen.length,readyAtEntry:seen.filter(r=>r.readyOnEntry).length,
     ...(mode==='paced'?{readyPercent:seen.length?Math.round(100*seen.filter(r=>r.readyOnEntry).length/seen.length):null,
      visibleWaitOver500ms:seen.filter(r=>r.visibleWaitMs>500).length,unobserved:rows.length-seen.length}:{}),
     loaded:rows.filter(r=>r.loadedMs!==null).length,maxVisibleWaitMs:seen.length?Math.max(...seen.map(r=>r.visibleWaitMs)):null,
     receivedImageBytes:[...bytes.values()].reduce((a,b)=>a+b,0),
     bytesOutsideObservedBody:[...bytes].reduce((n,[key,size])=>n+(used.has(key)?0:size),0),
     queueTiming:load.stats().queueTiming});
    // Strict Mode can remount the same view before observation starts.
    if(p.last&&passes.at(-1)===p.last)passes.pop();
    p.last=pass;
    passes.push(pass);notify();
   }
  };
  current?.finish();current=owner;owners.set(load,owner);notify();
  return ()=>owner.finish();
 }
 function prepare(){automatic=[];matched=false;pending=null;}
 function requested(){return mode==='saved'||mode==='named'||mode==='paced';}
 async function select(rows,open){
  const epoch=scope,expected=target,choices=expected?[expected]:rows.filter(named);
  const result={chosen:null,inspected:0,selectionPolicy:expected?'manual-revision':'named-c24'};
  if(choices.length!==1)return result;
  result.inspected=1;
  const v=await open(choices[0]);
  if(!epoch||epoch!==scope||!requested()||!same(v.article,choices[0])||!named(v.article)||(v.pictureCount??v.ids.length)!==18)return result;
  target={articleId:v.article.articleId,articleRevision:v.article.articleRevision};
  matched=true;return {...result,chosen:v};
 }
 function report(){
  if(!requested())return null;
  return {version:'C25',...(mode==='paced'?{profile:'C30-paced'}:{}),fixture:'C24-18',sameRevisionVerified:matched&&manual.length>0&&automatic.length>0,selectionVerified:matched,reason,manual:manual.slice(),automatic:automatic.slice(),
   semantics:'Open starts at reader request. Visibility sampled in body, image load event is not physical paint. Wait accumulates only during visible intervals per picture. Bytes are completed reader payloads before close, excluding cache hits. Viewer swipes and missed viewport samples may inflate the outside-body estimate. No cold-cache assumption.'};
 }
 return {paced:()=>mode==='paced',bind,start,stop,reset,begin,mount,select,prepare,requested,report,
  owner:load=>owners.get(load),snapshot:()=>mode+':'+manual.length,
  subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);}};
}
module.exports={createReading,reading:createReading()};
