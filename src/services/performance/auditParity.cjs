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
module.exports={auditParity};
