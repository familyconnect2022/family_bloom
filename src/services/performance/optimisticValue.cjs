'use strict';
// C10: a scope-owned, single-flight desired-value reconciler. No transport,
// persistence or retry engine: Firebase SDK retains ownership of its writes.
// Immutable values supplied by caller; equal content preserves references.
function createOptimisticValue(initial,equal=Object.is){
 let version=0,sequence=0;
 let state={base:initial,value:initial,ready:false,pending:null};
 const snapshot=()=>state;
 function reset(){version++;state={base:initial,value:initial,ready:false,pending:null};}
 function receive(value){
  const base=equal(state.base,value)?state.base:value;
  const dirty=!equal(state.value,state.base);
  if(base!==state.base)version++;
  const next=state.pending||dirty?state.value:equal(state.value,base)?state.value:base;
  if(state.ready&&base===state.base&&next===state.value)return;
  state={...state,base,value:next,ready:true};
 }
 function edit(value){
  if(!state.ready||state.pending||equal(state.value,value))return false;
  state={...state,value};return true;
 }
 function begin(){
  if(!state.ready||state.pending||equal(state.base,state.value))return null;
  const token={id:++sequence,value:state.value,version};
  state={...state,pending:token};return token;
 }
 function ack(token){
  if(!token||state.pending!==token)return false;
  // Prefer a changed authoritative snapshot observed while writing; otherwise
  // the acknowledged desired value is the new base. Later snapshots still win.
  const base=version!==token.version?state.base:equal(state.base,token.value)?state.base:token.value;
  if(base!==state.base)version++;
  state={...state,base,value:equal(state.value,base)?state.value:base,pending:null};return true;
 }
 function fail(token){
  if(!token||state.pending!==token)return false;
  state={...state,value:equal(state.value,state.base)?state.value:state.base,pending:null};return true;
 }
 return {snapshot,reset,receive,edit,begin,ack,fail};
}
module.exports={createOptimisticValue};
