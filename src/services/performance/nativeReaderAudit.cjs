'use strict';
const {reading}=require('./reading.cjs');
// Mounted Garden owns the view. Only a numeric sample token crosses the
// registration boundary. The selected article never enters the report.
let slot;
function registerGarden(sample,adapter){
 const owner={sample,adapter};
 slot=owner;
 return ()=>{if(slot===owner)slot=null;};
}
async function runNativeReader(sample,fixture,guard,{sleep=ms=>new Promise(r=>setTimeout(r,ms)),clock=()=>globalThis.performance?.now?.()??Date.now(),timeout=30000}={}){
 const paced=reading.paced();
 if(paced)timeout+=120000;
 const entry=slot;
 if(!fixture||!entry||entry.sample!==sample||!guard())return {status:'BLOCKED',reason:!fixture?'NO_IMAGE_FIXTURE':'READER_ADAPTER_UNAVAILABLE'};
 const passes=[];
 let reason;
 for(let round=1;round<=2;round++){
  const start=clock(),elapsed=()=>Math.max(0,Math.round(clock()-start));
  let active=true,opened=false,failed=false;
  const valid=()=>active&&slot===entry&&guard()&&elapsed()<timeout;
  const probe={decoded:new Set(),pictures:0,height:0,content:0,scroll:null,failed:false};
  const result={round,status:'PARTIAL'};
  try{
   const check=()=>{
    if(slot!==entry||!guard())throw Error('READER_AUDIT_INTERRUPTED');
    if(elapsed()>=timeout)throw Error('READER_AUDIT_TIMEOUT');
    if(failed||probe.failed)throw Error('READER_LOAD_FAILED');
   };
   check();
   void Promise.resolve().then(()=>valid()&&entry.adapter.open(fixture,probe,valid))
    .then(()=>{opened=true;},()=>{failed=true;});
   while(true){
    check();
    if(opened&&probe.scroll&&probe.height>0&&probe.content>0)break;
    await sleep(100);
   }
   result.openMs=elapsed();result.pictures=probe.pictures;result.initialDecoded=probe.decoded.size;
   if(!probe.pictures||probe.pictures>20)throw Error('PICTURE_LIMIT');
   if(paced){
    await sleep(2000);check();result.stationaryLoaded=probe.decoded.size;
    result.pace='half-viewport-per-1.5s';
   }else if(reading.requested()){
    await sleep(2000);check();result.stationaryLoaded=probe.decoded.size;
    for(const step of [.65,1.3,2,Infinity,0]){
     check();if(!probe.scroll)throw Error('READER_AUDIT_INTERRUPTED');
     probe.scroll(Math.min(Math.max(0,probe.content-probe.height),step*probe.height));
     await sleep(step===Infinity?500:700);
    }
    check();result.afterJumpAndReturn=probe.decoded.size;
   }
   let y=0;const scrollStart=elapsed();let scrollEnd=scrollStart;
   while(true){
    check();
    if(!probe.scroll)throw Error('READER_AUDIT_INTERRUPTED');
    const end=Math.max(0,probe.content-probe.height);
    if(y>=end&&probe.decoded.size===probe.pictures)break;
    const moved=y<end;
    if(moved){y=Math.min(end,y+Math.max(1,Math.floor(probe.height*(paced ? 0.5 : 0.7))));probe.scroll(y);scrollEnd=elapsed();}
    await sleep(paced&&moved?1500:180);
   }
   result.allDecodedMs=elapsed();result.scrollCommandsMs=scrollEnd-scrollStart;result.afterLastCommandMs=result.allDecodedMs-scrollEnd;result.status='MEASURED';
  }catch(e){
   reason=['READER_AUDIT_INTERRUPTED','READER_AUDIT_TIMEOUT','READER_LOAD_FAILED','PICTURE_LIMIT'].includes(e?.message)?e.message:'READER_AUDIT_ERROR';
  }finally{
   active=false;
   result.decoded=probe.decoded.size;result.queueTiming=probe.queueTiming?.()??null;
   entry.adapter.close(probe);
   passes.push(result);
  }
  // Wait for actual native unmount before opening the same revision again.
  while(probe.scroll&&guard()&&slot===entry&&elapsed()<timeout)await sleep(75);
  result.closed=!probe.scroll;
  if(!result.closed||reason){reason=reason||'READER_CLOSE_TIMEOUT';break;}
 }
 return {status:!reason&&passes.length===2?'MEASURED':'PARTIAL',reason,passes,
  semantics:'native ArticleBody, scroll commands and Image onLoad, same authorized revision, first open may be warm, no screen paint measurement'};
}
module.exports={registerGarden,runNativeReader};
