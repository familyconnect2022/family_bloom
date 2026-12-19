'use strict';
const {reading}=require('./reading.cjs');
// Only the five primary destinations are reportable. Never retain URLs, user IDs
// or document contents in samples. Scope is an in-memory equality fence only.
const tabs=['home','moments','planner','family','play'];
const now=()=>globalThis.performance?.now?.()??Date.now();
function distribution(rows,key){
 const values=rows.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);
 const rank=p=>values.length?values[Math.ceil(values.length*p)-1]:null;
 return {samples:values.length,p50Ms:rank(.5),p95Ms:rank(.95)};
}
function summarize(rows){
 const stats=list=>({attempted:list.length,route:distribution(list,'routeMs'),focus:distribution(list,'effectMs'),
  frame:distribution(list,'frameMs'),data:distribution(list,'dataMs')});
 return {...stats(rows),byTab:tabs.map(tab=>({tab,...stats(rows.filter(r=>r.tab===tab))}))};
}
function createTabSession(clock=now){
 let scope=null,platform=null,record=null,saved=null,cursor=null,dock=null,expiry=null;
 const subscribers=new Set(),waiters=new Set();
 const notify=()=>{for(const fn of subscribers)fn();};
 const wake=()=>{for(const fn of [...waiters])fn();};
 function wait(ms){return new Promise(resolve=>{
  const finish=()=>{clearTimeout(id);waiters.delete(finish);resolve();};
  const id=setTimeout(finish,ms);waiters.add(finish);
 });}
 // Independent from the legacy manual cursor. A capture belongs to one visit.
 let visit=null;
 function observe(owner,tab,start){
  visit=scope&&scope===owner?{tab,start,marks:{}}:null;
  return visit;
 }
 function capture(tab,owner=scope){
  return owner&&owner===scope&&visit?.tab===tab?visit:null;
 }
 function mark(handle,key){
  if(!handle||handle!==visit||!['scheduledMs','firedMs','restoringMs','nativeLiveEventMs'].includes(key))return;
  const elapsed=clock()-handle.start;
  if(Number.isFinite(elapsed)&&elapsed>=0)handle.marks[key]??=Math.round(elapsed);
 }
 function bind(next,device){
  reading.bind(next);
  if(next!==scope||device!==platform){
   visit=null;clearTimeout(expiry);scope=next;platform=device;cursor=record=saved=null;notify();wake();
  }
 }
 function start(){
  if(!scope||record)return false;
  saved=null;cursor=null;record={startedAt:new Date().toISOString(),rows:[]};
  expiry=setTimeout(()=>stop('TIME_LIMIT'),300000);notify();return true;
 }
 function stop(reason='USER'){
  if(reason==='BACKGROUND')reading.stop(reason);
  if(!record)return;
  clearTimeout(expiry);
  const rows=record.rows;
  saved={kind:'bloom-manual-tabs',version:'C25',platform,startedAt:record.startedAt,finishedAt:new Date().toISOString(),
   reason,summary:summarize(rows),steps:rows,semantics:'Tab selection to committed path, focus effect, frame opportunity and reported state. No physical paint measurement. Null means unobserved. Snapshot arrival is relative to selection, not query duration.'};
  record=cursor=null;notify();
 }
 function begin(tab,mode){
  if(!scope||!tabs.includes(tab)||!!record!==(mode==='manual'))return null;
  if(record?.rows.length>=60){stop('SAMPLE_LIMIT');return null;}
  const row={tab,routeMs:null,effectMs:null,frameMs:null,dataMs:null,state:null};
  if(tab==='moments')Object.assign(row,{cacheSnapshotMs:null,serverSnapshotMs:null});
  record?.rows.push(row);
  cursor={row,start:clock(),mode};return row;
 }
 function event(tab,key,state){
  if(!cursor||cursor.row.tab!==tab)return;
  const row=cursor.row,elapsed=Math.max(0,Math.round(clock()-cursor.start));
  if(elapsed>15000)return;
  if(key==='effectMs'&&['loading','cached','ready','static','error'].includes(state)){
   if(row.state===null||row.state==='loading')row.state=state;
   if(state!=='loading'&&state!=='error')row.dataMs??=elapsed;
  }
  if(Object.hasOwn(row,key)&&key!=='tab'&&key!=='state')row[key]??=elapsed;
  wake();
 }
 function route(tab){
  if(!cursor)return;
  if(tab===cursor.row.tab)event(tab,'routeMs');
  else if(cursor.row.routeMs!==null)cursor=null;
 }
 function attach(fn){dock=fn;return ()=>{if(dock===fn)dock=null;};}
 function select(tab){return !!dock&&tabs.includes(tab)&&dock(tab);}
 function comparison(steps){
  const rows=steps.slice(0,25).map(s=>s.eventTiming).filter(Boolean);
  return {version:'C25',automatic:summarize(rows),switchesOnly:summarize(rows.slice(1)),manual:saved,
   semantics:'First automatic entry includes opening tabs. Compare repeated switches separately. Missing events remain null.'};
 }
 return {observe,capture,mark,release:handle=>{if(handle===visit)visit=null;},observing:()=>!!cursor,bind,start,stop,begin,event,route,wait,attach,select,comparison,
  active:()=>!!record,report:()=>saved,snapshot:()=>record?'running':saved?'finished':'idle',
  subscribe:fn=>{subscribers.add(fn);return ()=>subscribers.delete(fn);},
  finishAuto:()=>{if(cursor?.mode==='auto')cursor=null;},
  snapshotEvent:cached=>event('moments',cached?'cacheSnapshotMs':'serverSnapshotMs')};
}
module.exports={tabSession:createTabSession(),createTabSession};
