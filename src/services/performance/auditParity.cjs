'use strict';
// Compare the same 25 path observations. Never substitute native live time or
// count the three additional screen probes as tab switches.
// Derive timings from existing observations only. Never log arbitrary route names.
function screenCoverage(steps){
 const names=['home','moments','planner','family','play','learning','garden','notifications'];
 const valid=x=>Number.isFinite(x)&&x>=0;
 return {version:'C26',semantics:'Sampled data state, not paint. Initial entry reported separately. No additional requests.',
  screens:names.map(tab=>{
   const rows=steps.filter(s=>s.tab===tab);
   const elapsed=s=>s?.status==='MEASURED'&&['ready','cached'].includes(s.readiness?.state)&&valid(s.readiness.dataStateMs)?s.readiness.dataStateMs:null;
   const repeated=rows.slice(1).map(elapsed).filter(valid).sort((a,b)=>a-b);
   return {tab,attempts:rows.length,firstDataMs:elapsed(rows[0]),repeatSamples:repeated.length,
    repeatMedianMs:repeated.length?repeated[Math.ceil(repeated.length/2)-1]:null,
    static:rows.filter(s=>s.status==='MEASURED'&&s.readiness?.state==='static').length,
    errors:rows.filter(s=>s.readiness?.state==='error').length};
  })};
}
function auditParity(steps) {
 const tabs=steps.slice(0,25);
 const values=tabs.filter(s=>s.status==='MEASURED'&&Number.isFinite(s.routeAckMs)&&s.routeAckMs>=0)
  .map(s=>s.routeAckMs).sort((a,b)=>a-b);
 const rank=p=>values.length?values[Math.ceil(values.length*p/100)-1]:null;
 const measured=steps.filter(s=>s.status==='MEASURED');
 return {version:'C25',screenCoverage:screenCoverage(steps),timingToleranceMs:200,routeLatency:{method:'nearest-rank',measurement:'observed path only, including initial entry; excludes screen paint',
  planned:25,attempted:tabs.length,samples:values.length,excluded:tabs.length-values.length,p50Ms:rank(50),p95Ms:rank(95)},
  readiness:{observed:measured.filter(s=>s.readiness?.focusEffectMs!=null).length,
   ...Object.fromEntries(['ready','cached','static','loading','error'].map(state=>[state,measured.filter(s=>s.readiness?.state===state).length]))},
  extraRoutes:['learning','garden','notifications'].map(tab=>({tab,status:steps.slice(25).find(s=>s.tab===tab)?.status??'UNMEASURED'}))};
}

// Additive C27 measurement: keep legacy observations unchanged. Missing events
// are null, and only an explicit event timestamp can establish observation lag.
function measurementV1(steps,platform,planned=steps.length){
 const valid=x=>Number.isFinite(x)&&x>=0;
 const ms=x=>valid(x)?x:null;
 const states=['loading','ready','cached','static','error','unknown'];
 const allowed=['home','moments','planner','family','play','learning','garden','notifications'];
 const predicates={home:platform==='web'?'home-summary-state':'home-boolean',moments:'moments-state',planner:'planner-state',family:'family-static',play:'play-static',learning:'learning-state',garden:'garden-state',notifications:'notifications-state'};
 const samples=steps.map((s,i)=>{
  const r=s.readiness??{}, m=s.measurementEvents??{};
  const state=states.includes(r.state)?r.state:'unknown';
  const observed=ms(r.focusEffectMs), event=ms(m.focusEventMs);
  return {ordinal:i+1,kind:i===0?'initial':i<25?'switch':'extra',
   tab:allowed.includes(s.tab)?s.tab:null,
   status:s.status==='FAIL'?'failed':s.status!=='MEASURED'?'unmeasured':r.status==='MEASURED'&&state!=='error'?'measured':observed!==null?'partial':'unmeasured',
   state,routeAckMs:ms(s.routeAckMs),nativeLiveObservedMs:platform==='android'?ms(s.liveReadyMs):null,
   driverDurationMs:ms(s.durationMs),
   nativeLiveEventMs:platform==='android'?ms(m.nativeLiveEventMs):null,
   lifecycle:platform==='android'?{scheduledMs:ms(m.scheduledMs),firedMs:ms(m.firedMs),restoringMs:ms(m.restoringMs)}:null,
   focusEventMs:event,focusObservedMs:observed,
   dataEventMs:ms(m.dataEventMs),dataObservedMs:ms(r.dataStateMs),
   frameEventMs:ms(m.frameEventMs),frameObservedMs:ms(r.frameOpportunityMs),
   focusObservationLagMs:event!==null&&observed!==null&&observed>=event?observed-event:null,
   predicate:allowed.includes(s.tab)?predicates[s.tab]:null,physicalPaintMs:null};
 });
 const summarize=(rows,expected)=>{
  const values=rows.filter(r=>r.status!=='failed').map(r=>r.routeAckMs).filter(valid).sort((a,b)=>a-b);
  const rank=p=>values.length?values[Math.ceil(values.length*p)-1]:null;
  return {planned:expected,attempted:rows.length,notAttempted:Math.max(0,expected-rows.length),
   ...Object.fromEntries(['measured','partial','unmeasured','failed'].map(k=>[k,rows.filter(r=>r.status===k).length])),
   states:Object.fromEntries(states.map(k=>[k,rows.filter(r=>r.state===k).length])),
   route:{samples:values.length,p50Ms:rank(.5),p95Ms:rank(.95)}};
 };
 return {version:1,legacy:{tabLatency:'driver-duration',readyIncludesStatic:platform==='web'},semantics:'Event and sampled observation are distinct; frame opportunity is not physical paint.',
  initial:summarize(samples.slice(0,1),Math.min(1,planned)),switches:summarize(samples.slice(1,25),Math.max(0,Math.min(25,planned)-1)),
  extra:summarize(samples.slice(25),Math.max(0,planned-25)),samples};
}

module.exports={auditParity,measurementV1};
