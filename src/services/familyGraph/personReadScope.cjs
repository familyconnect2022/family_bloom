'use strict';
// Runtime-only single-flight. No settled graph cache or write authorization.
function createPersonReadScope(){
 let scope=null,epoch=0;
 const pending=new Map();
 function setScope(uid,fid,stamp){
  const next=uid&&fid&&stamp?JSON.stringify([uid,fid,stamp]):null;
  if(next!==scope){scope=next;epoch++;pending.clear();}
 }
 function read(uid,fid,kind,work){
  const captured=epoch;
  const matches=scope&&JSON.parse(scope).slice(0,2).every((v,i)=>v===[uid,fid][i]);
  const key=JSON.stringify([uid,fid,kind]);
  if(matches&&pending.has(key))return pending.get(key);
  const request=Promise.resolve().then(()=>{
   if(captured!==epoch)throw Error('GRAPH_SCOPE_CHANGED');
   return work();
  }).then(value=>{
   if(captured!==epoch)throw Error('GRAPH_SCOPE_CHANGED');
   return value;
  });
  if(matches)pending.set(key,request);
  const release=()=>{if(pending.get(key)===request)pending.delete(key);};
  void request.then(release,release);
  return request;
 }
 return {setScope,read};
}
const personReadScope=createPersonReadScope();
module.exports={createPersonReadScope,personReadScope};
