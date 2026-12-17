'use strict';
// Aggregate only already sanitized attempt telemetry; no URL, request body or account identifier.
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
function distribution(values){
 const a=values.filter(finite).sort((x,y)=>x-y);const n=a.length;
 return {count:n,minMs:n?a[0]:null,medianMs:n?Math.round((a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2):null,p95Ms:n?a[Math.ceil(n*.95)-1]:null,maxMs:n?a[n-1]:null};
}
const initPhases=['handlerModules','runtimeInit','firebaseInit','providerInit'];
function transportAudit(events,dropped=0){
 const headers=new Map(),completed=new Map();
 for(const e of events){if(e.metric==='apiResponse')headers.set(e.attemptId,e);if(e.metric==='apiCompleted')completed.set(e.attemptId,e);}
 const groups=new Map();
 for(const e of completed.values()){
  if(!['readArticle','readCommunityArticle','readArticleMedia','readCommunityArticleMedia','readArticleMediaBatch','list','listArticles','listCommunityArticles','read','readMedia'].includes(e.action))continue;
  const key=JSON.stringify([e.source,e.action,e.route]);let g=groups.get(key);
  if(!g){g={source:e.source,action:e.action,route:e.route,total:[],headers:[],server:[],outsideServer:[],body:[],conversion:[],slowHeaderGap:0,verify:[],shared:null,startup:Object.fromEntries(initPhases.map(k=>[k,[]]))};groups.set(key,g);}
  const h=headers.get(e.attemptId)?.durationMs,s=e.serverTiming?.totalMs;
  const counts=e.serverTiming?.counts;
  for(const k of initPhases)g.startup[k].push(e.serverTiming?.phases?.[k]?.ms);
  g.verify.push(e.serverTiming?.phases?.firebaseVerify?.ms);
  const keys=['sharedVerify','sharedMembership','sharedArticle','sharedHeader','firstRuntimeRead'];
  if(keys.every(k=>counts?.[k]===0||counts?.[k]===1)){
   g.shared??={samples:0};g.shared.samples++;
   for(const k of keys)g.shared[k]=(g.shared[k]??0)+counts[k];
  }
  g.total.push(e.durationMs);g.headers.push(h);g.server.push(s);g.body.push(e.responseBodyMs);g.conversion.push(e.binaryConversionMs);
  if(finite(h)&&finite(s)&&h>=s){g.outsideServer.push(h-s);if(h-s>=2000)g.slowHeaderGap++;}
 }
 return {status:dropped?'PARTIAL':groups.size?'MEASURED':'UNMEASURED',groups:[...groups.values()].map(g=>({source:g.source,action:g.action,route:g.route,completed:distribution(g.total).count,total:distribution(g.total),headers:distribution(g.headers),server:distribution(g.server),outsideServerBeforeHeaders:distribution(g.outsideServer),body:distribution(g.body),conversion:distribution(g.conversion),slowHeaderGap:g.slowHeaderGap,firebaseVerify:distribution(g.verify),gatewaySharing:g.shared,startup:Object.fromEntries(initPhases.map(k=>[k,distribution(g.startup[k])]))})),semantics:'Outside-server gap is client time to headers minus measured handler trace (runtimeInit includes firebaseInit, handlerModules is outside trace, providerInit may overlap service); may include scheduling, network, gateway and cold start. Not an attribution to any one phase. Missing fields remain null; body and conversion are measured only where available.'};
}
module.exports={distribution,transportAudit};
