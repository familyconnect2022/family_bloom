'use strict';
// Developer-only, in-memory navigation driver. It owns the run independently
// of any inspector screen, and never stores account/family identifiers in a report.
function createAutoTestController({clock=()=>globalThis.performance?.now?.()??Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),timeoutMs=8000,settleMs=350}={}){
 let ctx=null,active=null,state={running:false,report:null,completed:0,total:25,step:null};
 const listeners=new Set();
 const emit=next=>{state=next;for(const f of [...listeners])f();};
 const empty=()=>({running:false,report:null,completed:0,total:25,step:null});
 const snapshot=()=>state;
 const subscribe=f=>{listeners.add(f);return()=>listeners.delete(f);};
 const traceEnd=(run,discard=false)=>{if(!run.trace)return null;const id=run.trace;run.trace=null;return run.finishTrace(id,discard);};
 function configure(next){
  if(ctx?.scope!==next?.scope){
   const old=active;active=null;ctx=next;
   if(old)traceEnd(old,true);
   emit(empty());
  }else ctx=next;
 }
 function disconnect(){configure(null);}
 const valid=run=>active===run&&ctx?.scope===run.scope&&!run.cancelled&&ctx.foreground();
 const reason=run=>active!==run||ctx?.scope!==run.scope?'SCOPE_CHANGED':run.cancelled?'CANCELLED':'BACKGROUND';
 function check(run){if(!valid(run))throw Error(reason(run));}
 async function go(run,target,settle=true){
  check(run);const before=ctx.path,started=clock();
  // A route acknowledgement is not a paint, a physical tap or a data-ready signal.
  if(before!==target.path)ctx.navigate(target.href);
  while(true){
   check(run);
   if(ctx.path===target.path)break;
   if(ctx.path!==before)throw Error('UNEXPECTED_ROUTE');
   if(clock()-started>=timeoutMs)throw Error('ROUTE_TIMEOUT');
   await sleep(75);
  }
  const durationMs=Math.max(0,Math.round(clock()-started));
  if(settle){await sleep(settleMs);check(run);if(ctx.path!==target.path)throw Error('UNEXPECTED_ROUTE');}
  return durationMs;
 }
 async function execute(run){
  const steps=[];let failure=null,returned=false,trace=null;
  try{
   for(let cycle=1;cycle<=5;cycle++)for(const target of run.routes){
    check(run);
    emit({...state,step:{cycle,tab:target.id}});
    try{const durationMs=await go(run,target);steps.push({cycle,tab:target.id,status:'MEASURED',durationMs});emit({...state,completed:steps.length});}
    catch(e){const code=e?.message;steps.push({cycle,tab:target.id,status:'FAIL',durationMs:null,reason:['ROUTE_TIMEOUT','UNEXPECTED_ROUTE','SCOPE_CHANGED','CANCELLED','BACKGROUND'].includes(code)?code:'NAVIGATION_ERROR'});throw e;}
   }
  }catch(e){failure=['ROUTE_TIMEOUT','UNEXPECTED_ROUTE','SCOPE_CHANGED','CANCELLED','BACKGROUND'].includes(e?.message)?e.message:'NAVIGATION_ERROR';}
  // Never hijack an unexpected route or re-enter a revoked/backgrounded scope.
  if(valid(run)&&failure!=='UNEXPECTED_ROUTE'&&[run.origin.path,...run.routes.map(t=>t.path)].includes(ctx.path)){
   try{await go(run,run.origin,false);returned=true;}catch{if(!failure)failure='RETURN_TIMEOUT';}
  }
  if(active!==run)return;
  try{trace=traceEnd(run,false);}catch{if(!failure)failure='TRACE_ERROR';}
  active=null;
  const status=failure?(['BACKGROUND','CANCELLED','SCOPE_CHANGED'].includes(failure)?'BLOCKED':'FAIL'):returned&&steps.length===25?'MEASURED':'FAIL';
  emit({running:false,completed:steps.filter(s=>s.status==='MEASURED').length,total:25,step:null,report:{
   kind:'bloom-auto-test-v2',schemaVersion:1,platform:run.platform,mode:'in-app-read-only',
   benchmarkStages:run.benchmarkStages,benchmarkInspector:run.benchmarkInspector,
   navigation:{id:'AW-T02-ROUTE',status,reason:failure??undefined,cycles:5,steps,returned,inspector:trace,
    evidence:'committed-path-only',unmeasured:['physicalTap','screenPaint','dataReady','noDuplicateListeners','firestoreBilledReads','cpu','ram','networkWireBytes']},
   blocked:['AW-T01','AW-T03','AW-T04','AW-T06','AW-T07-LOCAL','AW-T07','AW-T08','AW-T09','AW-T10','AW-T11','AW-01']
  }});
 }
 function start({benchmarkStages=[],benchmarkInspector=null}={}){
  if(active||!ctx?.scope||!ctx.foreground()||ctx.path!==ctx.origin.path||ctx.routes.length!==5)return false;
  const trace=ctx.startTrace();if(!trace)return false;
  const run={scope:ctx.scope,platform:ctx.platform,routes:ctx.routes.map(t=>({...t})),origin:{...ctx.origin},trace,finishTrace:ctx.finishTrace,benchmarkStages,benchmarkInspector,cancelled:false};
  active=run;emit({running:true,report:null,completed:0,total:25,step:null});
  void execute(run);
  return true;
 }
 function cancel(){if(active)active.cancelled=true;}
 return {configure,disconnect,snapshot,subscribe,start,cancel};
}
const autoTestController=createAutoTestController();
module.exports={createAutoTestController,autoTestController};
