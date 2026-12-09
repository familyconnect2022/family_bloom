'use strict';
// Shared local-only G1 recorder. Never accept arbitrary text, paths, or payloads.
const metrics=Object.freeze(['apiAttempt','apiResponse','apiTransportError','apiCompleted','apiFailed','imageCacheReuse','imageCacheMiss','imageRetry','listenerAcquire','listenerRelease','listenerStart','listenerStop']);
const valid=new Set(metrics);
const scenarios=Object.freeze(Array.from({length:10},(_,i)=>'G1-T'+String(i+1).padStart(2,'0')));
const coverage=Object.freeze({web:['apiAttempt','apiResponse','apiTransportError','apiCompleted','apiFailed','imageCacheReuse','imageCacheMiss','imageRetry'],android:['apiAttempt','apiResponse','apiTransportError','apiCompleted','apiFailed','imageCacheReuse','imageCacheMiss','imageRetry','listenerAcquire','listenerRelease','listenerStart','listenerStop']});
let run=null,sequence=0;
const now=()=>globalThis.performance?.now?.()??Date.now();
function discard(){run=null;}
function start(platform,scenario){
 if(!Object.prototype.hasOwnProperty.call(coverage,platform)||!scenarios.includes(scenario)||run?.running)return false;
 run={runId:Date.now().toString(36)+'-'+(++sequence).toString(36)+'-'+Math.random().toString(36).slice(2),platform,scenario,started:now(),running:true,durationMs:0,counts:Object.fromEntries(coverage[platform].map(k=>[k,0])),events:[],dropped:0};
 return true;
}
function record(target,metric,duration){
 if(!target||target!==run||!target.running||!valid.has(metric)||!Object.prototype.hasOwnProperty.call(target.counts,metric))return;
 target.counts[metric]++;
 if(target.events.length>=5000){target.dropped++;return;}
 const event={metric,tMonoMs:Math.max(0,Math.round(now()-target.started))};
 if(Number.isFinite(duration)&&duration>=0)event.durationMs=Math.round(duration);
 target.events.push(event);
}
function mark(metric){if(run?.running)record(run,metric);}
function span(startMetric,okMetric,errorMetric){
 if(!run?.running)return undefined;
 const target=run,t=now();if(startMetric)record(target,startMetric);let done=false;
 return ok=>{if(done)return;done=true;record(target,ok===true?okMetric:errorMetric,Math.max(0,now()-t));};
}
function stop(){if(run?.running){run.durationMs=Math.max(0,Math.round(now()-run.started));run.running=false;}}
function summary(){return run?{runId:run.runId,platform:run.platform,scenarioId:run.scenario,running:run.running,durationMs:run.running?Math.max(0,Math.round(now()-run.started)):run.durationMs,counts:{...run.counts},droppedEvents:run.dropped}:null;}
function report(){return run&&!run.running?{schemaVersion:1,...summary(),coverage:run.platform==='web'?'draft-api and article image reader':'draft-api, article image reader and shared realtime registry',clock:globalThis.performance?.now?'monotonic':'wall-clock-fallback',events:run.events.map(e=>({...e})),unmeasured:['firestoreReadsWrites','billedReadsWrites','backendTargets','cloudinary','server','cpu','ram','render','wireBytes','startup','socket',...(run.platform==='web'?['listeners']:[])]}:null;}
module.exports={start,stop,discard,mark,span,summary,report,scenarios};
