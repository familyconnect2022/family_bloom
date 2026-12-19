'use strict';
const {createNotificationTiming}=require('./notificationTiming.cjs');
const {reading}=require('./reading.cjs');
const {tabSession}=require('./tabSession.cjs');
const {runNativeReader}=require('./nativeReaderAudit.cjs');
const {auditParity,measurementV1}=require('./auditParity.cjs');
// Developer-only, in-memory navigation driver. It owns the run independently
// of any inspector screen, and never stores account/family identifiers in a report.
// AW-T02 has five tabs over five cycles. Additional audit routes have a
// different workload and must not affect the tab latency distribution.
const {tabReadiness}=require('./tabReadiness.cjs');
const auditRoutes=Object.freeze([
 {id:'learning',path:'/learning-library',href:'/(home)/(learning)/learning-library'},
 {id:'garden',path:'/learning-articles',href:'/(home)/(learning)/learning-articles?garden=1'},
 {id:'notifications',path:'/notifications',href:'/(activity)/(notifications)/notifications'}
].map(Object.freeze));
let sampleSequence=0;
function tabLatency(steps){
 const tabs=steps.slice(0,25);
 function summarize(rows){
  const values=rows.filter(s=>s.status==='MEASURED'&&Number.isFinite(s.durationMs)&&s.durationMs>=0)
   .map(s=>s.durationMs).sort((a,b)=>a-b);
  const rank=p=>values.length?values[Math.ceil(values.length*p/100)-1]:null;
  return {samples:values.length,excluded:rows.length-values.length,p50Ms:rank(50),p95Ms:rank(95)};
 }
 const ids=[...new Set(tabs.map(s=>s.tab))];
 return {method:'nearest-rank',measurement:'observed route acknowledgement, excluding settle time and screen paint',
  planned:25,attempted:tabs.length,...summarize(tabs),
  byTab:ids.map(tab=>({tab,...summarize(tabs.filter(s=>s.tab===tab))}))};
}

function createAutoTestController({clock=()=>globalThis.performance?.now?.()??Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),timeoutMs=8000,settleMs=350}={}){
 let ctx=null,active=null,state={running:false,report:null,completed:0,total:25,step:null};
 const listeners=new Set();
 const observes=(sample,tab)=>active?.extended&&active.sampleId===sample&&state.step?.tab===tab&&valid(active);
 function commitScreen(sample,tab){
  if(!observes(sample,tab))return;
  active.commits.set(tab,(active.commits.get(tab)??0)+1);
 }
 function beginImage(){
  const run=active,sample=run?.sampleId;
  if(!observes(sample,'moments'))return;
  const t=clock();run.images.started++;
  let done=false;
  return ok=>{
   if(done||run!==active)return;
   if(ok===null||!observes(sample,'moments')){done=true;run.images.interrupted++;return;}
   done=true;
   if(ok){run.images.loaded++;run.images.totalMs+=Math.max(0,Math.round(clock()-t));}
   else run.images.errors++;
  };
 }
 const pending=()=>ctx?.readPending?.()??null;
 // Keep the series in the controller across inspector unmounts. Each
 // iteration still uses the platform's full, independently timed suite.
 let series=null;
 function stackDepth(){
  try{const n=ctx?.readStackDepth?.();return Number.isSafeInteger(n)&&n>0?n:null;}catch{return null;}
 }
 function emit(next){
  if(series?.phase==='running'&&next.report&&!next.running){
   const report=next.report, nav=report.navigation;
   if(series.endurance){
    const passes=report.readingExperience?.automatic;
    if(report.readerUI?.status!=='MEASURED'||passes?.length!==2||
       !nav?.steps?.every(s=>s.readiness?.status==='MEASURED'&&s.readiness.state!=='error')||
       report.listenerLifecycle?.status!=='MEASURED'||nav.inspector?.counts?.apiFailed!==0||
       !passes.every(p=>p.visible===18&&p.loaded===18)||report.benchmarkInspector?.counts?.apiFailed!==0)
     report.runStatus='PARTIAL';
   }
   const runs=[...series.runs,report];
   const measured=nav?.returned===true&&nav.status==='MEASURED'&&nav.steps?.length===(series.navigationOnly?25:28);
   const complete=measured&&runs.length===3&&runs.every(r=>r.runStatus==='COMPLETE');
   const phase=complete?'complete':!measured||runs.length===3?'partial':'waiting';
   series={...series,runs,phase};
   if(series.endurance&&phase!=='waiting')reading.reset();
  }
  state=series?{...next,series}:next;
  for(const f of [...listeners])f();
 }
 function beginSeries(navigationOnly=false,endurance=false){
  if(active||!ctx?.scope||!ctx.foreground()||ctx.path!==ctx.origin.path||
     series?.phase==='waiting'||series?.phase==='running')return false;
  if(endurance){
   if(navigationOnly||reading.snapshot()!=='idle:0')return false;
   reading.start(true,true);
   if(!reading.paced())return false;
  }
  series={...(endurance?{endurance:true,profile:'C30',tabDwellMs:24000}:{}),kind:'bloom-audit-series',version:1,platform:ctx.platform,planned:3,navigationOnly:navigationOnly===true,phase:'waiting',runs:[]};
  emit(empty());
  return true;
 }
 function claimSeries(expected){
  if(!series||series!==expected||series.phase!=='waiting')return null;
  if(!ctx?.scope||!ctx.foreground()||ctx.path!==ctx.origin.path){stopSeries();return null;}
  const ticket=series={...series,phase:'running'};
  emit(empty());
  return ticket;
 }
 function finishLaunch(ticket){
  if(ticket===series&&!active)stopSeries();
 }
 function stopSeries(){
  if(!series||!['waiting','running'].includes(series.phase))return;
  series={...series,phase:'partial'};
  if(series.endurance)reading.reset();
  if(active)cancel();
  emit({...state,series});
 }

 const empty=()=>({running:false,report:null,completed:0,total:25,step:null});
 const snapshot=()=>state;
 const subscribe=f=>{listeners.add(f);return()=>listeners.delete(f);};
 const navigationErrors=['ROUTE_TIMEOUT','UNEXPECTED_ROUTE','SCOPE_CHANGED','CANCELLED','BACKGROUND','NATIVE_DOCK_TIMEOUT','NATIVE_TAB_COMMIT_TIMEOUT','NATIVE_TAB_PREVENTED','NATIVE_DRIVER_ABORTED'];
 const traceEnd=(run,discard=false)=>{if(!run.trace)return null;const id=run.trace;run.trace=null;return run.finishTrace(id,discard);};
 function configure(next){
  if(ctx?.scope!==next?.scope){
   if(series?.endurance&&reading.paced())reading.reset();
   series=null;
   const old=active;old?.diagnostic?.finish(true);tabSession.release(old?.visit);active=null;ctx=next;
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
  if(settle)run.visit=tabSession.observe(run.scope,target.id,started);
  // A route acknowledgement is not a paint, a physical tap or a data-ready signal.
  let routeAckMs=null;
  const pathSeen=()=>{if(routeAckMs===null&&valid(run)&&ctx.path===target.path)routeAckMs=Math.max(0,Math.round(clock()-started));};
  if(before!==target.path){await ctx.navigate(target.href,()=>valid(run),pathSeen);check(run);}
  while(true){
   check(run);
   if(ctx.path===target.path)break;
   if(ctx.path!==before)throw Error('UNEXPECTED_ROUTE');
   if(clock()-started>=timeoutMs)throw Error('ROUTE_TIMEOUT');
   await (tabSession.observing()?tabSession.wait(75):sleep(75));
  }
  const durationMs=Math.max(0,Math.round(clock()-started));
  pathSeen();
  let readiness,measurementEvents=settle&&run.visit?run.visit.marks:undefined;
  if(settle&&run.extended){
   let focusEffectMs=null,frameOpportunityMs=null,dataStateMs=null,criticalReadyMs=null,last=null;
   const deadline=clock()+4000;
   while(true){check(run);if(ctx.path!==target.path)throw Error('UNEXPECTED_ROUTE');const sample=tabReadiness.read(run.sampleId,target.id);
    if(sample){last=sample.state;const ms=Math.max(0,Math.round(clock()-started));const timing=tabReadiness.timing(run.sampleId,target.id,sample.token);if(timing){measurementEvents??={};const relative=t=>Number.isFinite(t)&&t>=started&&t<=clock()?Math.round(t-started):null;if(focusEffectMs===null)measurementEvents.focusEventMs=relative(timing.eventAt);if(dataStateMs===null&&sample.state!=='loading')measurementEvents.dataEventMs=relative(timing.eventAt);if(frameOpportunityMs===null&&sample.frameOpportunity)measurementEvents.frameEventMs=relative(timing.frameAt);}if(focusEffectMs===null)focusEffectMs=ms;if(sample.frameOpportunity&&frameOpportunityMs===null)frameOpportunityMs=ms;if(sample.criticalReady===true&&criticalReadyMs===null)criticalReadyMs=ms;if(sample.state!=='loading'&&dataStateMs===null)dataStateMs=ms;if(frameOpportunityMs!==null&&dataStateMs!==null)break;}
    if(clock()>=deadline)break;await (tabSession.observing()?tabSession.wait(75):sleep(75));
   }
   readiness={status:focusEffectMs===null?'UNMEASURED':dataStateMs===null||frameOpportunityMs===null?'PARTIAL':'MEASURED',focusEffectMs,frameOpportunityMs,dataStateMs,...(target.id==='home'?{criticalReadyMs}:{}),state:last,frameOpportunity:frameOpportunityMs!==null,criticalReady:criticalReadyMs!==null,semantics:'observed focused screen effect and reported data state; may reuse retained data; frame opportunity is not screen paint'};
  }
  if(settle){
   // Keep idle time out of the route acknowledgement. Check ownership during every dwell.
   const dwell=series?.phase==='running'&&series.endurance&&ctx.routes.some(t=>t.id===target.id);
   if(dwell){
    for(let left=series.tabDwellMs;left>0;left-=1000){
     await sleep(Math.min(left,1000));check(run);
     if(ctx.path!==target.path)throw Error('UNEXPECTED_ROUTE');
    }
   }else{await sleep(settleMs);check(run);if(ctx.path!==target.path)throw Error('UNEXPECTED_ROUTE');}
  }
  return {durationMs,routeAckMs,...(run.routes.some(t=>t.id===target.id)&&before!==target.path&&ctx.evidence==='native-focused-committed-tab-and-live-lifecycle'?{liveReadyMs:durationMs}:{}),readiness,measurementEvents};
 }
 async function execute(run){
  const steps=[];let readerUI,failure=null,returned=false,trace=null;
  try{
   // These are registry totals at route boundaries. Never export keys,
   // user IDs or raw snapshots, or infer leaks from retained subscribers.
   const sampleRegistry=()=>{
    try{
     const s=ctx.readListenerSnapshot?.();
     const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
     const graph=s?.ownership?.filter(row=>row.kind==='family.graph.snapshot');
     const graphRunning=ctx.platform==='android'&&Array.isArray(graph)?graph.filter(row=>row.running).length:null;
     return {active:count(s?.active),subscribers:count(s?.subscribers),idle:count(s?.idle),graphRunning};
    }catch{return null;}
   };
   let familyVisit=null;
   for(const {cycle,target} of run.plan){
    check(run);
    run.sampleId=String(++sampleSequence);
    const enteringFamily=run.extended&&target.id==='family';
    const before=enteringFamily?sampleRegistry():null;
    emit({...state,step:{cycle,tab:target.id}});
    const eventTiming=tabSession.begin(target.id,'auto');
    try{const {durationMs,routeAckMs,liveReadyMs,measurementEvents,readiness:timed}=await go(run,target);
     const sample=tabReadiness.read(run.sampleId,target.id);
     const readiness=timed??(!run.extended&&sample?{state:sample.state,frameOpportunity:sample.frameOpportunity,criticalReady:sample.criticalReady}:undefined);
     if(familyVisit){familyVisit.nextRoute=sampleRegistry();familyVisit=null;}
     if(enteringFamily)familyVisit={before,onFamily:sampleRegistry(),nextRoute:null};
     tabSession.release(run.visit);tabSession.finishAuto();
     steps.push({cycle,tab:target.id,status:'MEASURED',...(eventTiming?{eventTiming}:{}),...(familyVisit?{registryAtFamilyVisit:familyVisit}:{}),durationMs,routeAckMs:eventTiming?.routeMs??routeAckMs,liveReadyMs,...(measurementEvents?{measurementEvents}:{}),...(readiness?{readiness}:{})});emit({...state,completed:steps.length});}
    catch(e){tabSession.release(run.visit);tabSession.finishAuto();const code=valid(run)?e?.message:reason(run);steps.push({cycle,tab:target.id,status:'FAIL',durationMs:null,reason:navigationErrors.includes(code)?code:'NAVIGATION_ERROR'});throw e;}
    if(run.extended&&target.id==='garden'){
     const guard=()=>valid(run)&&ctx.path===target.path;
     const state=steps[steps.length-1].readiness?.state;
     readerUI=['ready','cached'].includes(state)
      ?await runNativeReader(run.sampleId,run.fixture,guard,{clock,sleep})
      :{status:'BLOCKED',reason:'GARDEN_NOT_READY'};
     check(run);if(!guard())throw Error('UNEXPECTED_ROUTE');
    }
   }
  }catch(e){failure=!valid(run)?reason(run):navigationErrors.includes(e?.message)?e.message:'NAVIGATION_ERROR';}
  // Never hijack an unexpected route or re-enter a revoked/backgrounded scope.
  if(valid(run)&&failure!=='UNEXPECTED_ROUTE'&&[run.origin.path,...run.plan.map(t=>t.target.path)].includes(ctx.path)){
   try{await go(run,run.origin,false);returned=true;}catch{if(!failure)failure='RETURN_TIMEOUT';}
  }
  let listenerLifecycle;const atReturnPending=pending();
  if(returned&&valid(run)&&ctx.readListenerSnapshot){
   try{
    const atReturn=ctx.readListenerSnapshot();
    // Includes Dashboard (1200ms) and Planner (1800ms) release windows.
    await sleep(2000);
    if(valid(run)&&ctx.path===run.origin.path){
     listenerLifecycle={status:'MEASURED',settleMs:2000,atReturn,afterSettle:ctx.readListenerSnapshot(),
      semantics:'shared registry only; retained subscribers are not proof of leaks or billed reads'};
    }else{
     failure=valid(run)?'UNEXPECTED_ROUTE':reason(run);
     listenerLifecycle={status:'BLOCKED',reason:failure};
    }
   }catch{failure='LISTENER_SNAPSHOT_ERROR';}
  }
  if(active!==run)return;
  try{trace=traceEnd(run,false);}catch{if(!failure)failure='TRACE_ERROR';}
  const afterSettle=pending();
  const images={...run.images};
  images.unresolved=Math.max(0,images.started-images.loaded-images.errors-images.interrupted);
  const lists=steps.filter(s=>s.tab==='moments'&&s.readiness?.state==='ready').map(s=>s.readiness.dataStateMs).filter(Number.isFinite);
  const runtimeObservation={
   screenCommits:{status:run.commits.size?'MEASURED':'UNMEASURED',coverage:'focused screen effects only, excludes children and paint',groups:[...run.commits].map(([module,commits])=>({module,commits}))},
   moments:{coverage:'live feed readiness and mounted preview callbacks during focused samples, including retained data',
    cases:[{id:'MOMENT-LIVE-LIST',status:lists.length?'MEASURED':'UNMEASURED',readyMs:lists},
     {id:'MOMENT-LIVE-IMAGES',status:images.errors||images.started>images.loaded?'PARTIAL':images.loaded?'MEASURED':'UNMEASURED',...images,meanMs:images.loaded?Math.round(images.totalMs/images.loaded):null}]}
  };
  active=null;
  const status=failure?(['BACKGROUND','CANCELLED','SCOPE_CHANGED'].includes(failure)?'BLOCKED':'FAIL'):returned&&steps.length===run.plan.length?'MEASURED':'FAIL';
  emit({running:false,completed:steps.filter(s=>s.status==='MEASURED').length,total:run.plan.length,step:null,report:{
   kind:'bloom-auto-test-v2',schemaVersion:1,platform:run.platform,mode:'in-app-read-only',
   reportVersion:'2.2.12',runMode:run.extended?'production-audit':'suite',runId:run.id,
   startedAt:run.startedAt,finishedAt:new Date().toISOString(),runStatus:status==='MEASURED'&&(!run.extended||(readerUI?.status==='MEASURED'&&steps.every(s=>s.readiness?.status==='MEASURED'&&s.readiness.state!=='error')&&!run.benchmarkStages.some(s=>s.status==='FAIL'||s.diagnostic?.cases?.some(c=>c.status==='FAIL'))))&&(!(run.extended)||!reading.requested()||reading.report()?.automatic.length===2)?'COMPLETE':'PARTIAL',
   ...(run.extended?{auditVersion:'1.1',runtimeObservation,requestLifecycle:{atReturn:atReturnPending,afterSettle,atStop:trace?.counts?trace.counts.apiAttempt-trace.counts.apiCompleted-trace.counts.apiFailed:null,semantics:'instrumented API only'},readerUI:readerUI??{status:'BLOCKED',reason:'GARDEN_NOT_MEASURED'},readinessSummary:auditParity(steps).readiness}:{}),
   ...(listenerLifecycle?{listenerLifecycle}:{}),
   benchmarkStages:run.benchmarkStages,benchmarkInspector:run.benchmarkInspector,
   ...(run.extended&&reading.requested()?{readingExperience:reading.report()}:{}),
   ...(run.diagnostic?{notificationTimingV1:run.diagnostic.finish()}:{}),
   measurementV1:measurementV1(steps,run.platform,run.plan.length),auditParity:auditParity(steps),tabComparison:tabSession.comparison(steps),
   auditStack:{before:run.depthBefore,after:returned?stackDepth():null},
   navigation:{id:'AW-T02-ROUTE',status,reason:failure??undefined,cycles:5,plannedSteps:run.plan.length,steps,tabLatency:tabLatency(steps),returned,inspector:trace,
    evidence:run.evidence,unmeasured:['physicalTap','screenPaint','dataReady','noDuplicateListeners','firestoreBilledReads','cpu','ram','networkWireBytes']},
   blocked:['AW-T01','AW-T03','AW-T04','AW-T06','AW-T07-LOCAL','AW-T07','AW-T08','AW-T09','AW-T10','AW-T11','AW-01','AW-C10-READ','AW-C10-MUTATION','AW-C10-PERFORMANCE']
  }});
 }
 function start({suiteStartedAt,fixture,benchmarkStages=[],benchmarkInspector=null}={}){
  if(active||!ctx?.scope||!ctx.foreground()||ctx.path!==ctx.origin.path||ctx.routes.length!==5)return false;
  const trace=ctx.startTrace();if(!trace)return false;
  const plan=Array.from({length:5},(_,i)=>ctx.routes.map(target=>({cycle:i+1,target:{...target}}))).flat();
  const extended=!!ctx.extended&&benchmarkStages.length>0;
  if(extended)for(const target of auditRoutes)plan.push({cycle:1,target});
  const run={depthBefore:stackDepth(),commits:new Map(),images:{started:0,loaded:0,errors:0,interrupted:0,totalMs:0},fixture,plan,extended,id:trace,startedAt:suiteStartedAt??new Date().toISOString(),scope:ctx.scope,platform:ctx.platform,evidence:ctx.evidence??'committed-path-only',routes:ctx.routes.map(t=>({...t})),origin:{...ctx.origin},trace,finishTrace:ctx.finishTrace,benchmarkStages,benchmarkInspector,cancelled:false};
  if(run.extended)run.diagnostic=createNotificationTiming(clock);
  active=run;emit({running:true,report:null,completed:0,total:plan.length,step:null});
  void execute(run);
  return true;
 }
 function cancel(){if(active){active.diagnostic?.finish(true);tabSession.release(active.visit);active.cancelled=true;}}
 function notificationLoad(){
  if(active?.diagnostic&&state.step?.tab==='notifications'&&valid(active)&&
     active.visit&&active.visit===tabSession.capture('notifications',active.scope))return active.diagnostic.load();
 }
 return {beginSeries,claimSeries,finishLaunch,stopSeries,notificationLoad,configure,disconnect,snapshot,subscribe,start,cancel,commitScreen,beginImage,sampleId:()=>active?.sampleId??null};
}

// Native-only adapter. Wait for a focused native navigator, a committed tab
// identity and its existing lifecycle owner. Never retry a dispatched press.
// The entry route may resolve to the last selected tab; only known tab paths
// are accepted during that handoff. No physical tap / paint is claimed.
async function navigateNativeTab({pathSeen,target,origin,routes,readRoute,readDock,openRoute,guard,clock=()=>globalThis.performance?.now?.()??Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),timeoutMs=8000}){
 const started=clock();
 const check=()=>{if(!guard())throw Error('NATIVE_DRIVER_ABORTED');};
 const known=path=>routes.find(r=>r.path===path);
 const wait=async(predicate,timeoutCode)=>{
  while(true){check();const value=predicate();if(value)return value;if(clock()-started>=timeoutMs)throw Error(timeoutCode);await (tabSession.observing()?tabSession.wait(75):sleep(75));}
 };
 const readCurrent=()=>{
  const route=readRoute();
  if(route.path===origin.path)return null;
  if(!route.inTabs||!known(route.path))throw Error('UNEXPECTED_ROUTE');
  return route;
 };
 check();
 const entering=readRoute().path===origin.path;
 if(entering)openRoute('/(tabs)');
 const initial=await wait(()=>{
  const route=readCurrent();if(!route)return null;
  const bridge=readDock(),state=bridge?.snapshot();
  if(!state?.focused||state.tab!==known(route.path)?.id||!state.live)return null;
  return {bridge,route};
 },'NATIVE_DOCK_TIMEOUT');
 check();
 if(initial.route.path!==target.path){
  const before=initial.route.path;
  const outcome=initial.bridge.press(target.id);
  if(!outcome||outcome.prevented||!outcome.navigated)throw Error('NATIVE_TAB_PREVENTED');
  await wait(()=>{
   const route=readCurrent();
   if(!route||![before,target.path].includes(route.path))throw Error('UNEXPECTED_ROUTE');
   if(route.path===target.path)pathSeen?.();
   const state=readDock()?.snapshot();
   return route.path===target.path&&state?.focused&&state.tab===target.id&&state.live;
  },'NATIVE_TAB_COMMIT_TIMEOUT');
 }
 check();
}

const autoTestController=createAutoTestController();
module.exports={auditRoutes,createAutoTestController,autoTestController,navigateNativeTab};
