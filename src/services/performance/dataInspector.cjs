'use strict';
// Shared local-only G1 recorder. Never accept arbitrary text, paths, or payloads.
const metrics=Object.freeze(['apiAttempt','apiResponse','apiTransportError','apiCompleted','apiFailed','apiRetry','imageCacheReuse','imageCacheMiss','imageRetry','listenerAcquire','listenerRelease','listenerStart','listenerStop']);
const valid=new Set(metrics);
const scenarios=Object.freeze([...Array.from({length:10},(_,i)=>'G1-T'+String(i+1).padStart(2,'0')),'G1-T05A','G1-T05B']);
const guidedCases=Object.freeze([
 {id:'G1-T05A',title:'1. Mở bài lần đầu',hint:'Mở một bài có nhiều ảnh; chờ ảnh hiện đủ rồi trở lại công cụ.'},
 {id:'G1-T05B',title:'2. Mở lại cùng bài 5 lần',hint:'Dùng đúng bài 1; mở và thoát 5 lần, chờ ảnh hiện đủ mỗi lần. Không xóa cache.'},
 {id:'G1-T06',title:'3. Đăng bài',hint:'Tạo bài có chữ và 3 ảnh trong nhà kiểm thử, không chia sẻ cộng đồng; đợi kết quả.'},
 {id:'G1-T07',title:'4. Bản nháp và đồng bộ',hint:'Tạo, lưu, đồng bộ, mở lại, sửa và đồng bộ lần nữa. Nếu lỗi, giữ dữ liệu và xuất báo cáo.'},
 {id:'G1-T02',title:'5. Chuyển tab (Android)',hint:'Chuyển qua các tab chính 5 vòng rồi trở về công cụ.'}
].map(Object.freeze));
const apiActions=new Set(['listArticles','listCommunityArticles','searchArticles','searchCommunityArticles','getArticleStats','readCommunityArticle','readCommunityArticleMedia','getLearningPenName','setLearningPenName','uploadLocalArticleMedia','prepareLocalArticleMediaUpload','confirmLocalArticleMediaUpload','publishLocalArticle','localArticleStatus','articleCoverOptions','articleStatus','publishArticle','readArticle','readArticleMedia','readArticleMediaBatch','withdrawArticle','deleteArticle','list','get','acquire','renew','release','stage','commit','read','uploadMedia','readMedia','listTrash','remove','restoreTrash','listFormDrafts','getFormDraft','saveFormDraft','trashFormDraft','restoreFormDraft','stageFormImage','readFormImage','saveFormImages','stageFormMedia','readFormMedia','saveFormMedia','prepareDirectFormVideo','confirmDirectFormVideo','countSharingAnswers','stageSharingImage','publishSharingEntry','readSharingImage']);
for(const a of ['resolveLocalArticleMedia','prepareLocalArticleMediaBatch','confirmLocalArticleMediaBatch'])apiActions.add(a);
const safeErrors=new Set(['AUTH_CHANGED','AUTH_TIMEOUT','INVALID_TOKEN','AUTH_REQUIRED','NETWORK_ERROR','REQUEST_TIMEOUT','INVALID_RESPONSE','INVALID_IMAGE','PAYLOAD_TOO_LARGE','SYNC_HTTP_ERROR','INVALID_DRAFT_REQUEST','MEDIA_NOT_CONFIGURED']);
const retryReasons=new Set(['auth-refresh','upload-route-fallback']);
const coverage=Object.freeze({web:['apiAttempt','apiResponse','apiTransportError','apiCompleted','apiFailed','apiRetry','imageCacheReuse','imageCacheMiss','imageRetry'],android:['apiAttempt','apiResponse','apiTransportError','apiCompleted','apiFailed','apiRetry','imageCacheReuse','imageCacheMiss','imageRetry','listenerAcquire','listenerRelease','listenerStart','listenerStop']});
let run=null,sequence=0;
const now=()=>globalThis.performance?.now?.()??Date.now();
function discard(){run=null;}
function start(platform,scenario){
 if(!Object.prototype.hasOwnProperty.call(coverage,platform)||!scenarios.includes(scenario)||run?.running)return false;
 run={runId:Date.now().toString(36)+'-'+(++sequence).toString(36)+'-'+Math.random().toString(36).slice(2),platform,scenario,started:now(),running:true,durationMs:0,counts:Object.fromEntries(coverage[platform].map(k=>[k,0])),events:[],dropped:0,apiSequence:0};
 return true;
}
function record(target,metric,duration,detail){
 if(!target||target!==run||!target.running||!valid.has(metric)||!Object.prototype.hasOwnProperty.call(target.counts,metric))return;
 target.counts[metric]++;
 if(target.events.length>=5000){target.dropped++;return;}
 const event={metric,tMonoMs:Math.max(0,Math.round(now()-target.started))};
 if(Number.isFinite(duration)&&duration>=0)event.durationMs=Math.round(duration);
 if(detail)Object.assign(event,detail);
 target.events.push(event);
}
function mark(metric){if(run?.running)record(run,metric);}
function span(startMetric,okMetric,errorMetric){
 if(!run?.running)return undefined;
 const target=run,t=now();if(startMetric)record(target,startMetric);let done=false;
 return ok=>{if(done)return;done=true;record(target,ok===true?okMetric:errorMetric,Math.max(0,now()-t));};
}
// Attempt identifiers are local to the run. Never retain raw identifiers, URLs, errors or payloads.
const serverPhases=Object.freeze(['handlerModules','runtimeInit','firebaseInit','providerInit','firebaseVerify','membershipInitial','membershipFinal','communityAuthorMembership','communityPointerGet','articleGet','revisionRead','revisionHeaderGet','revisionVerify','articleMediaMetadataBatch','assetMetadataGet','cloudinaryDownload','cloudinaryHeaders','cloudinaryBody','cloudinaryBase64','integrityCheck','binaryPrepare','service']);
const serverCounters=Object.freeze(['documentGetAttempts','queryGetAttempts','queryDocsReturned']);
const articleReadActions=['readArticle','readCommunityArticle'];
const mediaReadActions=['readArticleMedia','readCommunityArticleMedia','readArticleMediaBatch'];
const optionalBatchCounters=['sharedVerify','sharedMembership','sharedArticle','sharedHeader','firstRuntimeRead','batchGetAttempts','batchDocsRequested'];
const boundedInt=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
function parseServerTiming(raw,action){
 if(typeof raw!=='string'||raw.length>4096)return null;
 try{
  const x=JSON.parse(raw);
  if(x?.v!==1||!boundedInt(x.totalMs,120000)||!x.phases||typeof x.phases!=='object'||Array.isArray(x.phases)||!x.counts||typeof x.counts!=='object'||Array.isArray(x.counts))return null;
  const phases={},counts={};
  for(const k of serverPhases){if(!Object.prototype.hasOwnProperty.call(x.phases,k))continue;const p=x.phases[k];if(!p||!boundedInt(p.calls,100)||p.calls<1||!boundedInt(p.ms,120000))return null;phases[k]={calls:p.calls,ms:p.ms};}
  const required=['firebaseVerify','membershipInitial','membershipFinal','articleGet','service',...(articleReadActions.includes(action)?['revisionRead']:['revisionVerify',action==='readArticleMediaBatch'?'articleMediaMetadataBatch':'assetMetadataGet','cloudinaryDownload','integrityCheck'])];
  for(const k of required)if(!phases[k])return null;
  for(const k of serverCounters){const v=x.counts[k];if(!boundedInt(v,10000))return null;counts[k]=v;}
  for(const k of optionalBatchCounters){if(Object.prototype.hasOwnProperty.call(x.counts,k)){if(!boundedInt(x.counts[k],10000))return null;counts[k]=x.counts[k];}}
  if(action==='readArticleMediaBatch'&&(!(counts.batchGetAttempts>=1)||![2,3].includes(counts.batchDocsRequested)||phases.cloudinaryDownload.calls!==counts.batchDocsRequested))return null;
  return {v:1,totalMs:x.totalMs,phases,counts};
 }catch{return null;}
}
function beginApiAttempt(action,route){
 if(!run?.running)return undefined;
 const target=run,t=now(),attemptId=++target.apiSequence;
 const detail={attemptId,action:apiActions.has(action)?action:'other',route:route==='web'?'web':'gateway'};
 let ended=false,responded=false,headersAt=0,httpStatus,mediaDetail,serverDetail;
 record(target,'apiAttempt',undefined,detail);
 return {
  response(status){if(ended||responded)return;responded=true;headersAt=now();httpStatus=Number.isInteger(status)&&status>=100&&status<=599?status:undefined;record(target,'apiResponse',headersAt-t,{...detail,...(httpStatus===undefined?{}:{httpStatus})});},
  mediaTransport(format,authMs,bodyMs,conversionMs,bodyBytes){
   if(ended||!responded||!['readArticleMedia','readCommunityArticleMedia','readArticleMediaBatch'].includes(detail.action)||!['binary','json'].includes(format))return;
   const bounded=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=120000?Math.round(v):undefined;
   const fields={transportFormat:format};
   for(const [k,v] of [['authTokenMs',authMs],['responseBodyMs',bodyMs],...(format==='binary'?[['binaryConversionMs',conversionMs]]:[])]){const n=bounded(v);if(n!==undefined)fields[k]=n;}
   if(format==='binary'&&Number.isSafeInteger(bodyBytes)&&bodyBytes>0&&bodyBytes<=(detail.action==='readArticleMediaBatch'?3145728:2097152))fields.decodedBodyBytes=bodyBytes;
   mediaDetail=fields;
  },
  serverTiming(raw){if(ended||!responded||httpStatus!==200||![...mediaReadActions,...articleReadActions].includes(detail.action))return;const parsed=parseServerTiming(raw,detail.action);if(parsed)serverDetail=parsed;},
  retry(reason){if(ended||!retryReasons.has(reason))return;record(target,'apiRetry',undefined,{...detail,retryReason:reason});},
  finish(ok,code,aborted=false,phase){if(ended)return;ended=true;const end=now();const failure=aborted===true?'ABORTED':safeErrors.has(code)?code:'OTHER';
   // Only local, fixed stage names. Never serialize an exception or response body.
   if(ok!==true&&httpStatus===200&&detail.action==='readArticleMedia'&&
      ['headers','binary-body','binary-verified','json-body','json-envelope'].includes(phase)){
    mediaDetail={...mediaDetail,mediaFailurePhase:phase};
   }
   if(!responded)record(target,'apiTransportError',end-t,{...detail,errorCategory:failure});
   record(target,ok===true&&responded?'apiCompleted':'apiFailed',end-t,{...detail,...(httpStatus===undefined?{}:{httpStatus}),...(responded?{responseToCompletionMs:Math.max(0,Math.round(end-headersAt))}:{}),...mediaDetail,...(ok===true&&responded&&serverDetail?{serverTiming:serverDetail}:{}),...(ok===true&&responded?{}:{errorCategory:failure})});
  }
 };
}
function stop(){if(run?.running){run.durationMs=Math.max(0,Math.round(now()-run.started));run.running=false;}}
function summary(){return run?{runId:run.runId,platform:run.platform,scenarioId:run.scenario,running:run.running,durationMs:run.running?Math.max(0,Math.round(now()-run.started)):run.durationMs,counts:{...run.counts},droppedEvents:run.dropped}:null;}
function serverCoverage(target){const samples=target.events.filter(e=>e.metric==='apiCompleted'&&['readArticleMedia','readCommunityArticleMedia','readArticleMediaBatch'].includes(e.action));const measured=samples.filter(e=>e.serverTiming);return {status:measured.length===0?'UNMEASURED':measured.length===samples.length&&!target.dropped?'MEASURED':'PARTIAL',completedMediaEvents:samples.length,measuredMediaEvents:measured.length,droppedEvents:target.dropped,readCounterKind:'attempted SDK operations, not billed reads',phaseSemantics:'nested phases may overlap'};}
function articleServerCoverage(target){const samples=target.events.filter(e=>e.metric==='apiCompleted'&&articleReadActions.includes(e.action)),measured=samples.filter(e=>e.serverTiming);return {status:measured.length===0?'UNMEASURED':measured.length===samples.length&&!target.dropped?'MEASURED':'PARTIAL',completedArticleEvents:samples.length,measuredArticleEvents:measured.length,droppedEvents:target.dropped,readCounterKind:'attempted SDK operations and requested documents, not billed reads',phaseSemantics:'nested and parallel phases may overlap'};}
function report(){return run&&!run.running?{schemaVersion:2,...summary(),coverage:run.platform==='web'?'draft-api and article image reader':'draft-api, article image reader and shared realtime registry',clock:globalThis.performance?.now?'monotonic':'wall-clock-fallback',events:run.events.map(e=>({...e,...(e.serverTiming?{serverTiming:JSON.parse(JSON.stringify(e.serverTiming))}:{})})),serverCoverage:serverCoverage(run),articleServerCoverage:articleServerCoverage(run),unmeasured:['firestoreReadsWrites','billedReadsWrites','backendTargets','authTokenTiming','callerRetryReason','responseDecodeBreakdown',...(serverCoverage(run).status==='MEASURED'?['serverColdStart','serverResponseTransfer']:['cloudinary','server']),'cpu','ram','render','wireBytes','startup','socket',...(run.platform==='web'?['listeners']:[])]}:null;}
module.exports={start,stop,discard,mark,span,summary,report,scenarios,guidedCases,beginApiAttempt};
