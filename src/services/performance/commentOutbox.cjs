'use strict';
// C10 durable intent journal. No network, no automatic replay, no author credentials.
// Adapter update must be atomic within its storage domain.
const MAX_ROWS=32,MAX_TEXT=16000,MAX_WIRE=600000;
const fail=code=>{throw Object.assign(Error(code),{code});};
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,180}$/.test(v);
const validCommentId=v=>validId(v)&&v.length>=12;
function normalize(row){
 if(!row||!validCommentId(row.id)||typeof row.text!=='string'||!row.text.trim()||row.text!==row.text.trim()||row.text.length>MAX_TEXT||!Number.isSafeInteger(row.createdAt)||row.createdAt<0)fail('OUTBOX_INVALID');
 return {id:row.id,text:row.text,createdAt:row.createdAt};
}
const same=(a,b)=>a.id===b.id&&a.text===b.text&&a.createdAt===b.createdAt;
function createCommentOutbox(store,{uid,familyId,postId}){
 if(!validId(uid)||!validId(familyId)||!validId(postId))fail('OUTBOX_SCOPE');
 const scope=JSON.stringify([uid,familyId,postId]);
 const key='bloom:comment-outbox:v1:'+scope;
 function decode(value){
  if(value===null)return [];
  if(!value||value.schema!==1||value.scope!==scope||!Array.isArray(value.rows)||value.rows.length>MAX_ROWS)fail('OUTBOX_INVALID');
  const rows=value.rows.map(normalize);
  if(new Set(rows.map(x=>x.id)).size!==rows.length||JSON.stringify(value).length>MAX_WIRE)fail('OUTBOX_INVALID');
  return rows;
 }
 function encode(rows){
  if(!rows.length)return null;
  const value={schema:1,scope,rows};
  if(rows.length>MAX_ROWS||JSON.stringify(value).length>MAX_WIRE)fail('OUTBOX_FULL');
  return value;
 }
 async function restore(){return decode(await store.read(key));}
 async function stage(input){
  const row=normalize(input);
  await store.update(key,old=>{
   const rows=decode(old),existing=rows.find(x=>x.id===row.id);
   if(existing){if(!same(existing,row))fail('OUTBOX_ID_CONFLICT');return old;}
   return encode([...rows,row]);
  });
  return row;
 }
 async function settle(input){
  const row=normalize(input);let removed=false;
  await store.update(key,old=>{
   const rows=decode(old),existing=rows.find(x=>x.id===row.id);
   if(!existing)return old;
   if(!same(existing,row))fail('OUTBOX_ID_CONFLICT');
   removed=true;return encode(rows.filter(x=>x.id!==row.id));
  });
  return removed;
 }
 // Called only with a server-confirmed snapshot. Reuse existing listener;
 // a matching ID alone is not sufficient proof that this intent committed.
 async function reconcileConfirmed(comments){
  const matches=new Map(comments.filter(c=>c&&c.authorUid===uid&&c.postId===postId&&validCommentId(c.id)&&typeof c.text==='string').map(c=>[c.id,c.text]));
  if(!matches.size)return [];
  let removed=[];
  await store.update(key,old=>{
   const rows=decode(old);
   removed=rows.filter(r=>matches.get(r.id)===r.text).map(r=>r.id);
   if(!removed.length)return old;
   const ids=new Set(removed);return encode(rows.filter(r=>!ids.has(r.id)));
  });
  return removed;
 }
 return {restore,stage,settle,reconcileConfirmed};
}
// The journal must be durable before any remote dispatch. A failed cleanup
// after an ACK is not a failed server write. Replaying the same ID remains safe.
const delivering=new WeakMap();
async function dispatchCommentIntent(outbox,intent,send,isCurrent){
 const row=normalize(intent);
 let pending=delivering.get(outbox);
 if(!pending){pending=new Map();delivering.set(outbox,pending);}
 const active=pending.get(row.id);
 if(active){
  if(!same(active.row,row))fail('OUTBOX_ID_CONFLICT');
  return active.work;
 }
 const work=deliver(outbox,row,send,isCurrent).finally(()=>{
  if(pending.get(row.id)?.work===work)pending.delete(row.id);
 });
 pending.set(row.id,{row,work});
 return work;
}
async function deliver(outbox,intent,send,isCurrent){
 await outbox.stage(intent);
 if(!isCurrent())return {status:'deferred'};
 await send();
 let cleanupPending=false;
 try{await outbox.settle(intent);}catch{cleanupPending=true;}
 return {status:'acked',cleanupPending};
}
module.exports={createCommentOutbox,dispatchCommentIntent};
