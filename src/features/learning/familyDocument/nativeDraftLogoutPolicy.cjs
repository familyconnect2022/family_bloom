'use strict';
const fail=()=>({ok:false,pending:0,failed:1});
function decodeLogoutResult(value,action){
 if(!value||value.protocol!==1||value.type!=='draftLogoutResult'||value.action!==action||value.ok!==true||!Number.isSafeInteger(value.pending)||value.pending<0||!Number.isSafeInteger(value.failed)||value.failed<0)return fail();
 return {ok:true,pending:value.pending,failed:value.failed};
}
const allowed=new Set(['nativeAuthorizePublication','list','get','read','readMedia','articleStatus','listTrash','acquire','renew','release','stage','commit','uploadMedia','remove']);
function allowLogoutRequest(action,body){return action==='sync'&&!!body&&typeof body==='object'&&!Array.isArray(body)&&allowed.has(body.action);}
async function prepareDraftLogout({families,run,ask,active}){
 if(!active())return false;
 let pending=0,failed=false;
 for(const familyId of families){if(!active())return false;let r;try{r=await run(familyId,'check');}catch{r=fail();}if(!r.ok||r.failed)failed=true;else pending+=r.pending;}
 if(!active())return false;
 if(!failed&&!pending)return true;
 // A verified session automatically flushes pending work; ask only if synchronization fails.
 let choice='sync';
 while(active()&&choice==='sync'){
  let bad=false;
  for(const familyId of families){if(!active())return false;let r;try{r=await run(familyId,'sync');}catch{r=fail();}if(!r.ok||r.failed||r.pending)bad=true;}
  if(!active())return false;
  if(!bad)return true;
  choice=await ask('sync-error',pending);
 }
 return active()&&choice==='leave';
}
module.exports={decodeLogoutResult,allowLogoutRequest,prepareDraftLogout};
