'use strict';
// In-memory per audit. Only numeric ordinals, fixed categories and relative
// durations leave this closure. Parallel phases overlap and must not be summed.
const phases=new Set(['total','preferences','shared','personal','activity','reminders',
 'memberDemand','memberStart','calendar','regular','yearly','history','seen',
 'queueCaller','merge','commit','commitRequested','cacheReuse']);
const outcomes=new Set(['ok','failed','partial','skipped','available','unknown','denied']);
function createNotificationTiming(clock=()=>globalThis.performance?.now?.()??Date.now()){
 let open=true,partial=false,dropped=0,sequence=0;
 const rows=[];
 function now(){
  try{const value=clock();if(Number.isFinite(value))return value;}catch{}
  partial=true;return null;
 }
 const epoch=now();
 function load(){
  if(!open)return;
  const ordinal=++sequence;
  function begin(phase){
   if(!open)return;
   if(!phases.has(phase)){partial=true;return;}
   if(rows.length>=128){dropped++;return;}
   const start=now();
   const row={load:ordinal,phase,startMs:start!==null&&epoch!==null&&start>=epoch?Math.round(start-epoch):null,
    elapsedMs:null,outcome:'pending'};
   rows.push(row);
   return (result='ok')=>{
    if(!open||row.outcome!=='pending')return;
    const end=now();
    if(start!==null&&end!==null&&end>=start)row.elapsedMs=Math.round(end-start);
    row.outcome=outcomes.has(result)?result:'unknown';
    if(row.elapsedMs===null||row.startMs===null||!['ok','skipped','available'].includes(row.outcome))partial=true;
   };
  }
  return {begin,point:(phase,result)=>begin(phase)?.(result)};
 }
 function finish(discard=false){
  if(!open)return;
  open=false;
  if(discard){rows.length=0;return;}
  return {version:1,status:!rows.length?'UNMEASURED':partial||dropped||rows.some(r=>r.outcome==='pending')?'PARTIAL':'MEASURED',
   dropped,records:rows,cacheHit:null,joined:null,queueWaitMs:null,billedReads:null,
   semantics:'Caller elapsed, overlapping phases. Commit requested is not paint. Availability does not prove freshness.'};
 }
 return {load,finish};
}
// Keep the exact original promise, including its rejection and ordering.
function observeRead(handle,phase,read){
 if(!handle)return read();
 let end;
 try{end=handle.begin(phase);}catch{return read();}
 let pending;
 try{pending=read();}catch(error){end?.('failed');throw error;}
 if(end)try{pending.then(()=>end(),error=>{
  let denied=false;
  try{denied=['permission-denied','firestore/permission-denied','unauthenticated','firestore/unauthenticated'].includes(error?.code);}catch{}
  end(denied?'denied':'failed');
 });}catch{end('unknown');}
 return pending;
}
module.exports={createNotificationTiming,observeRead};
