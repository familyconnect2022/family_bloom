'use strict';
const {createOptimisticValue}=require('./optimisticValue.cjs');
const {createCommentOutbox,dispatchCommentIntent}=require('./commentOutbox.cjs');
// No SDK, real storage or live mutations. Exercise failure before dispatch and after staging.
async function runOfflinePilot(guard){
 const check=()=>{if(!guard())throw Error('SCOPE_CHANGED');};
 check();
 const start=Date.now(),rows=new Map(),scope={uid:'fixture',familyId:'family',postId:'post'};
 const store={read:async k=>rows.get(k)??null,update:async(k,fn)=>{const v=fn(rows.get(k)??null);if(v===null)rows.delete(k);else rows.set(k,v);}};
 const intent={id:'offline-fixture-01',text:'fixture',createdAt:1},box=createCommentOutbox(store,scope);
 let sends=0;
 const send=async()=>{sends++;};
 const offline=await dispatchCommentIntent(box,intent,send,()=>false);
 const deferred=offline.status==='deferred'&&sends===0;
 check();
 const restored=createCommentOutbox(store,scope);
 const retained=(await restored.restore()).length===1;
 const deniedScope=(await createCommentOutbox(store,{...scope,familyId:'other'}).restore()).length===0;
 const retry=await dispatchCommentIntent(restored,intent,send,()=>true);
 const recovered=retry.status==='acked'&&sends===1&&(await restored.restore()).length===0;
 const value=createOptimisticValue(0);value.receive(1);value.edit(2);
 const pending=value.begin();value.receive(3);
 const rollback=value.fail(pending)&&value.snapshot().value===3&&!value.ack(pending);
 check();
 const metrics={deferred,retained,deniedScope,recovered,rollback};
 return {kind:'android-offline-simulation',mode:'synthetic-core-only',schemaVersion:1,limits:{intents:1},
 cases:[{id:'C11-OFFLINE-RETRY-ROLLBACK',status:Object.values(metrics).every(Boolean)?'PASS':'FAIL',durationMs:Date.now()-start,metrics}],
 unmeasured:['live mutations','device storage after restart','actual network interruption']};
}
module.exports={runOfflinePilot};
