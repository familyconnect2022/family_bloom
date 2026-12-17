'use strict';
const {createKeyedSerial}=require('./keyedSerial.cjs');
const {createRouteReadOwner}=require('./routeReadOwner.cjs');
const {isCacheFresh,isServerConfirmed}=require('./cachePolicy.cjs');
const {createOptimisticValue}=require('./optimisticValue.cjs');
const {createCommentOutbox,dispatchCommentIntent}=require('./commentOutbox.cjs');
// Synthetic in-process evidence only. Never touch live singleton owners, SDK,
// device storage, account scope, network, or data-inspector API counters.
async function runC10SyntheticAudit({guard,clock=()=>globalThis.performance?.now?.()??Date.now()}){
 const cases=[];
 const check=()=>{if(guard()!==true)throw Error('SCOPE_CHANGED');};
 const run=async(id,work)=>{check();const start=clock();let status='PASS',metrics={};try{metrics=await work();if(Object.values(metrics).some(v=>v===false))status='FAIL';}catch{status='FAIL';}check();cases.push({id,status,durationMs:Math.max(0,clock()-start),metrics});};
 await run('C10-ROUTE-FENCE',()=>{
  const owner=createRouteReadOwner();owner.open();const old=owner.begin(),duplicate=owner.begin();owner.close();owner.open();const current=owner.begin();const staleRejected=!old.isCurrent()&&!old.finish()&&current.isCurrent();const released=current.finish();
  return {duplicateSuppressed:duplicate===null,staleRejected,released};
 });
 await run('C10-CACHE-POLICY',()=>({freshBeforeExpiry:isCacheFresh(100,109,10),expiredAtBoundary:!isCacheFresh(100,110,10),futureRejected:!isCacheFresh(100,99,10),cachedSnapshotNotAck:!isServerConfirmed({fromCache:true,hasPendingWrites:false}),pendingSnapshotNotAck:!isServerConfirmed({fromCache:false,hasPendingWrites:true}),serverAck:isServerConfirmed({fromCache:false,hasPendingWrites:false})}));
 await run('C10-OPTIMISTIC-ACK',()=>{
  const v=createOptimisticValue({choice:0},(a,b)=>a.choice===b.choice);v.receive({choice:0});v.edit({choice:1});const pending=v.begin(),display=v.snapshot().value;
  const optimisticBeforeAck=display.choice===1&&v.snapshot().base.choice===0;const duplicateSuppressed=v.begin()===null;v.ack(pending);
  const stableAfterAck=v.snapshot().value===display;
  v.edit({choice:2});const failing=v.begin();v.fail(failing);const preciseRollback=v.snapshot().value===display;
  v.edit({choice:3});const old=v.begin();v.reset();v.receive({choice:4});
  return {optimisticBeforeAck,duplicateSuppressed,stableAfterAck,preciseRollback,lateAckRejected:!v.ack(old)&&v.snapshot().value.choice===4};
 });
 await run('C10-OUTBOX-SIM',async()=>{
  // Simulated atomic memory store and lost acknowledgment; not a disk test.
  const serial=createKeyedSerial(),order=[];
  let resume;
  const first=serial('fixture',()=>new Promise(resolve=>{resume=resolve;}));
  const failed=serial('fixture',()=>{order.push(1);throw Error('FIXTURE');}).catch(()=>true);
  const last=serial('fixture',()=>order.push(2));
  await serial('independent',()=>order.push(0));
  const independentKeys=order.join(',')==='0';
  resume();await Promise.all([first,failed,last]);
  const orderedAfterFailure=order.join(',')==='0,1,2';
  const state=new Map(),receipts=new Set(),store={read:async k=>state.get(k)??null,update:async(k,change)=>{const next=change(state.get(k)??null);if(next===null)state.delete(k);else state.set(k,next);}};
  const scope={uid:'fixture-user',familyId:'fixture-family',postId:'fixture-post'},intent={id:'fixture-comment-001',text:'synthetic',createdAt:1};
  let attempts=0,durableBeforeDispatch=false,lostAckObserved=false;
  const send=async()=>{durableBeforeDispatch=(await createCommentOutbox(store,scope).restore()).length===1;attempts++;receipts.add(intent.id);if(attempts===1)throw Error('SIMULATED_LOST_ACK');};
  try{await dispatchCommentIntent(createCommentOutbox(store,scope),intent,send,()=>true);}catch{lostAckObserved=true;}
  const restored=createCommentOutbox(store,scope),recovered=(await restored.restore()).length===1;
  const isolated=(await createCommentOutbox(store,{...scope,uid:'other-fixture'}).restore()).length===0;
  const result=await dispatchCommentIntent(restored,intent,send,()=>true);
  return {independentKeys,orderedAfterFailure,durableBeforeDispatch,lostAckObserved,recovered,isolated,oneSyntheticRemoteIdentity:receipts.size===1,settled:result.status==='acked'&&(await restored.restore()).length===0,syntheticAttempts:attempts};
 });
 return {kind:'bloom-c10-synthetic-audit',schemaVersion:1,mode:'synthetic-core-only',limits:{routeOwners:1,outboxIntents:1},cases,unmeasured:['actual shared store/cache hit rates','physical Firebase requests/listeners and billed reads','persistent storage after process death','authenticated mutations and revocation','native/web render and memory','whole-app C10 coverage']};
}
module.exports={runC10SyntheticAudit};
