'use strict';
const {distribution}=require('./transportAudit.cjs');
async function runMomentFeedAudit({read,guard,progress=()=>{},clock=()=>globalThis.performance?.now?.()??Date.now()}){
 const start=clock(),samples=[];let failures=0;
 for(let i=0;i<3;i++){
  if(!guard())throw Error('SCOPE_CHANGED');progress('G2.18 Moments '+(i+1)+'/3');
  try{const v=await read();if(!guard())throw Error('SCOPE_CHANGED');
   if(!v||!['fetchMs','normalizeMs','totalMs'].every(k=>Number.isFinite(v[k])&&v[k]>=0)||!Number.isInteger(v.pageCount)||v.pageCount<0||v.pageCount>18||!Number.isInteger(v.familyVisibleCount)||v.familyVisibleCount<0||v.familyVisibleCount>v.pageCount||typeof v.fromCache!=='boolean')throw Error('INVALID_SAMPLE');
   samples.push({fetchMs:v.fetchMs,normalizeMs:v.normalizeMs,totalMs:v.totalMs,pageCount:v.pageCount,familyVisibleCount:v.familyVisibleCount,fromCache:v.fromCache});
  }catch{if(!guard())throw Error('SCOPE_CHANGED');failures++;}
 }
 return {kind:'bloom-read-only-diagnostic',schemaVersion:1,mode:'live-read-only',limits:{momentPage:18,momentSamples:3},cases:[{id:'G2.18-MOMENT-FEED-SERVER',status:failures?'FAIL':'MEASURED',durationMs:Math.max(0,Math.round(clock()-start)),metrics:{samples,failures,fetch:distribution(samples.map(s=>s.fetchMs)),normalize:distribution(samples.map(s=>s.normalizeMs)),total:distribution(samples.map(s=>s.totalMs)),semantics:'sequential fresh server query; not screen ready, SDK cache hit, or billed reads'}}],unmeasured:['fullUiRender','firestoreBilledReads','networkWireBytes']};
}
module.exports={runMomentFeedAudit};
