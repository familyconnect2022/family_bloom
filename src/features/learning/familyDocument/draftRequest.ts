import {fetch as expoFetch} from 'expo/fetch';
import {readArticleBatch} from '../../../media/nativeBatch.cjs';
import {readNativeBinaryImage} from '../../../media/nativeArticleBinary.cjs';
import {beginApiAttempt} from '../../../services/performance/dataInspector.cjs';
import {getAuth} from '@react-native-firebase/auth';
import {ENV} from '../../../config/env';
const actions=new Set(['listArticles','listCommunityArticles','searchArticles','searchCommunityArticles','getArticleStats','readCommunityArticle','readCommunityArticleMedia','getLearningPenName','setLearningPenName','uploadLocalArticleMedia','prepareLocalArticleMediaUpload','confirmLocalArticleMediaUpload','publishLocalArticle','localArticleStatus','articleCoverOptions','articleStatus','publishArticle','readArticle','readArticleMedia','readArticleMediaBatch','withdrawArticle','deleteArticle','list','get','acquire','renew','release','stage','commit','read','uploadMedia','readMedia','listTrash','remove','restoreTrash','listFormDrafts','getFormDraft','saveFormDraft','trashFormDraft','restoreFormDraft','stageFormImage','readFormImage','saveFormImages','stageFormMedia','readFormMedia','saveFormMedia','prepareDirectFormVideo','confirmDirectFormVideo','countSharingAnswers','stageSharingImage','publishSharingEntry','readSharingImage']);
// Only concurrent binary reads by this Firebase user share acquisition.
const mediaTokens=new WeakMap<object,Promise<string>>();
function acquireToken(user:{getIdToken:()=>Promise<string>},share:boolean){
 if(!share)return user.getIdToken();
 const active=mediaTokens.get(user);
 if(active)return active;
 const pending=user.getIdToken();
 mediaTokens.set(user,pending);
 const release=()=>{if(mediaTokens.get(user)===pending)mediaTokens.delete(user);};
 void pending.then(release,release);
 return pending;
}
export async function nativeDraftRequest(uid:string,familyId:string,body:Record<string,unknown>,signal:AbortSignal,options?:{performanceTrace?:boolean}){
 const user=getAuth().currentUser,base=ENV.momentMediaApiUrl.trim().replace(/\/+$/,'');
 if(!user||user.uid!==uid)throw Object.assign(Error('AUTH_CHANGED'),{code:'AUTH_CHANGED'});
 if(!/^https:\/\/[^/?#]+$/.test(base)||!actions.has(String(body.action)))throw Object.assign(Error('INVALID_DRAFT_REQUEST'),{code:'INVALID_DRAFT_REQUEST'});
 const {_clientArticleBinary,...wireBody}=body;
 const batch=body.action==='readArticleMediaBatch';
 const media=batch||body.action==='readArticleMedia'||body.action==='readCommunityArticleMedia';
 const binary=media&&_clientArticleBinary===true;
 const performanceTrace=(media||body.action==='readArticle'||body.action==='readCommunityArticle')&&options?.performanceTrace===true&&user.emailVerified===true;
 const authStarted=Date.now();
 let authTimer:ReturnType<typeof setTimeout>|undefined;const pendingToken=acquireToken(user,binary);const token=await Promise.race([pendingToken,new Promise<never>((_,reject)=>{authTimer=setTimeout(()=>{if(mediaTokens.get(user)===pendingToken)mediaTokens.delete(user);reject(Object.assign(Error('AUTH_TIMEOUT'),{code:'AUTH_TIMEOUT'}));},15000);})]).finally(()=>{if(authTimer)clearTimeout(authTimer);});if(getAuth().currentUser?.uid!==uid)throw Object.assign(Error('AUTH_CHANGED'),{code:'AUTH_CHANGED'});if(signal.aborted)throw Object.assign(Error('DRAFT_REQUEST_ABORTED'),{code:'REQUEST_TIMEOUT'});
 const authMs=Math.max(0,Date.now()-authStarted),trace=beginApiAttempt(body.action,'gateway');
 let phase='headers';
 try{
 const payload=JSON.stringify({...wireBody,familyId,...(binary?{responseFormat:batch?'binary-batch-v1':'binary'}:{}),...(performanceTrace?{performanceTrace:true}:{})});
 const init={method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:payload,signal};
 const response=await (binary?expoFetch(base+'/api/editor/draft',init):fetch(base+'/api/editor/draft',init)).catch(()=>{throw Object.assign(Error(signal.aborted?'REQUEST_TIMEOUT':'NETWORK_ERROR'),{code:signal.aborted?'REQUEST_TIMEOUT':'NETWORK_ERROR'});});
 trace?.response(response.status);
 if(performanceTrace&&response.ok)trace?.serverTiming(response.headers.get('x-bloom-perf'));
 const bodyStarted=Date.now(),type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
 if(batch&&response.ok){
  if(!binary||type!=='application/vnd.bloom.image-batch.v1')throw Error('INVALID_IMAGE_BATCH');
  const {value,size}=await readArticleBatch(response,body.assetIds);
  if(getAuth().currentUser?.uid!==uid||signal.aborted)throw Error('READER_SCOPE_CHANGED');
  trace?.mediaTransport('binary',authMs,Math.max(0,Date.now()-bodyStarted),undefined,size);
  trace?.finish(true);return value;
 }
 if(binary&&response.ok&&type?.startsWith('image/')){
  phase='binary-body';
  const imageBytes=await readNativeBinaryImage(response);
  phase='binary-verified';
  if(getAuth().currentUser?.uid!==uid)throw Object.assign(Error('AUTH_CHANGED'),{code:'AUTH_CHANGED'});
  if(signal.aborted)throw Object.assign(Error('DRAFT_REQUEST_ABORTED'),{code:'REQUEST_TIMEOUT'});
  trace?.mediaTransport('binary',authMs,Math.max(0,Date.now()-bodyStarted),undefined,imageBytes.data.byteLength);
  trace?.finish(true);return {ok:true,imageBytes};
 }
 // Legacy JSON response is supported for older gateways; a denied or invalid
 // binary request is not silently retried.
 phase='json-body';
 const value=await response.json().catch(()=>{throw Object.assign(Error('INVALID_RESPONSE'),{code:'INVALID_RESPONSE'});});
 phase='json-envelope';
 if(media)trace?.mediaTransport('json',authMs,Math.max(0,Date.now()-bodyStarted));if(getAuth().currentUser?.uid!==uid)throw Object.assign(Error('AUTH_CHANGED'),{code:'AUTH_CHANGED'});if(signal.aborted)throw Object.assign(Error('DRAFT_REQUEST_ABORTED'),{code:'REQUEST_TIMEOUT'});
 if(!response.ok||value?.ok!==true){const code=typeof value?.code==='string'&&/^[A-Z][A-Z0-9_]{2,63}$/.test(value.code)?value.code:'SYNC_HTTP_ERROR';throw Object.assign(Error(code),{code});}trace?.finish(true);return value;
 }catch(e){trace?.finish(false,(e as {code?:unknown})?.code,signal.aborted,phase);throw e;}finally{trace?.finish(false,undefined,signal.aborted);}
}

export function nativeArticleRequest(uid:string,familyId:string,options?:{performanceTrace?:boolean}){return async(body:Record<string,unknown>)=>{const ctrl=new AbortController(),abort=()=>ctrl.abort();
 const {_clientArticleSignal,...payload}=body;
 const external=_clientArticleSignal as AbortSignal|undefined;
 if(external?.aborted)abort();
 external?.addEventListener('abort',abort);
 const timer=setTimeout(abort,35000);
 try{return await nativeDraftRequest(uid,familyId,payload,ctrl.signal,options);}
 finally{clearTimeout(timer);external?.removeEventListener('abort',abort);}};}
