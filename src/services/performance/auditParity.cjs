'use strict';
// Compare the same 25 path observations. Never substitute native live time or
// count the three additional screen probes as tab switches.
function auditParity(steps) {
 const tabs=steps.slice(0,25);
 const values=tabs.filter(s=>s.status==='MEASURED'&&Number.isFinite(s.routeAckMs)&&s.routeAckMs>=0)
  .map(s=>s.routeAckMs).sort((a,b)=>a-b);
 const rank=p=>values.length?values[Math.ceil(values.length*p/100)-1]:null;
 const measured=steps.filter(s=>s.status==='MEASURED');
 return {version:'C25',timingToleranceMs:200,routeLatency:{method:'nearest-rank',measurement:'observed path only, including initial entry; excludes screen paint',
  planned:25,attempted:tabs.length,samples:values.length,excluded:tabs.length-values.length,p50Ms:rank(50),p95Ms:rank(95)},
  readiness:{observed:measured.filter(s=>s.readiness?.focusEffectMs!=null).length,
   ...Object.fromEntries(['ready','cached','static','loading','error'].map(state=>[state,measured.filter(s=>s.readiness?.state===state).length]))},
  extraRoutes:['learning','garden','notifications'].map(tab=>({tab,status:steps.slice(25).find(s=>s.tab===tab)?.status??'UNMEASURED'}))};
}
module.exports={auditParity};
