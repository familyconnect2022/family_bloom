'use strict';
const {createOptimisticValue}=require('./optimisticValue.cjs');
const {isAuthorizationError}=require('./cachePolicy.cjs');
// Route-scoped poll adapter. Existing optimistic reconciler owns confirmed base.
// No persistent ballot cache, no TTL, no automatic duplicate transaction retry.
function createPollVoteDelivery(onChange){
 const entries=new Map();
 let view={votes:Object.create(null),busyIds:[]},visible=new Set(),read=null;
 const current=e=>entries.get(e.id)===e;
 const snapshot=()=>view;
 function publish(){
  const votes=Object.create(null),busyIds=[];
  for(const e of entries.values()){
   if(!visible.has(e.id))continue;
   const s=e.value.snapshot();
   const choice=e.pending?.choice??(s.ready?s.value:e.cached);
   if(choice!=null)votes[e.id]=choice;
   if(e.pending)busyIds.push(e.id);
  }
  const oldKeys=Object.keys(view.votes),keys=Object.keys(votes);
  const sameVotes=keys.length===oldKeys.length&&keys.every(id=>view.votes[id]===votes[id]);
  const sameBusy=busyIds.length===view.busyIds.length&&busyIds.every((id,i)=>id===view.busyIds[i]);
  if(sameVotes&&sameBusy)return;
  view={votes:sameVotes?view.votes:votes,busyIds:sameBusy?view.busyIds:busyIds};
  onChange(view);
 }
 function ensure(id){
  let e=entries.get(id);
  if(!e){e={id,value:createOptimisticValue(null),cached:null,epoch:0,flight:null,queued:false,pending:null};entries.set(id,e);}
  return e;
 }
 function clear(e){
  e.epoch++;e.value.reset();e.cached=null;e.queued=false;
 }
 const denied=error=>isAuthorizationError(error)||error?.message==='AUTH_CHANGED';
 function pump(e){
  if(!current(e)||!visible.has(e.id)||!read||!e.queued||e.flight||e.pending)return;
  e.queued=false;
  const epoch=e.epoch,load=read;
  const task=Promise.resolve().then(()=>{
   if(!current(e)||e.epoch!==epoch||e.pending)return null;
   return load(e.id);
  }).then(result=>{
   if(!result||!current(e)||e.epoch!==epoch||e.pending)return;
   if(result.confirmed===true){e.value.receive(result.choice);e.cached=null;}
   else if(!e.value.snapshot().ready)e.cached=result.choice;
   publish();
  },error=>{
   if(!current(e)||e.epoch!==epoch||e.pending)return;
   if(denied(error)){clear(e);publish();}
  }).finally(()=>{
   if(!current(e)||e.flight!==task)return;
   e.flight=null;pump(e);
  });
  e.flight=task;
 }
 function refresh(visibleIds,readIds,load){
  visible=new Set(visibleIds);read=load;
  for(const [id,e] of entries)if(!visible.has(id)&&!e.pending){entries.delete(id);e.epoch++;}
  for(const id of readIds)if(visible.has(id)){
   const e=ensure(id);e.queued=true;pump(e);
  }
  publish();
 }
 function begin(id,choice){
  if(!visible.has(id))return null;
  const e=ensure(id);if(e.pending)return null;
  // A read started before this write cannot become the post-write confirmed base.
  e.epoch++;
  let op=null;
  if(e.value.snapshot().ready&&e.value.edit(choice))op=e.value.begin();
  const token={id,choice,op};
  e.pending=token;publish();return token;
 }
 function finish(token,success,error){
  const e=token&&entries.get(token.id);
  if(!e||e.pending!==token)return false;
  e.epoch++;e.pending=null;
  if(success){
   if(token.op)e.value.ack(token.op);else e.value.receive(token.choice);
   e.cached=null;
  }else if(denied(error)){
   clear(e);
  }else{
   if(token.op)e.value.fail(token.op);
   // An unknown outcome is reconciled by reading, not by resending the vote.
   e.queued=true;
  }
  if(!visible.has(e.id)){entries.delete(e.id);e.epoch++;}
  publish();pump(e);return true;
 }
 function reset(){
  entries.clear();visible=new Set();read=null;view={votes:Object.create(null),busyIds:[]};
 }
 return {snapshot,refresh,begin,ack:token=>finish(token,true),fail:(token,error)=>finish(token,false,error),reset};
}
module.exports={createPollVoteDelivery};
