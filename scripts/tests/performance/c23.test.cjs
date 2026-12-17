'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),native=require('node:fs').existsSync('ANDROID_SOURCE_MANIFEST.json');
const {createMediaScheduler}=require(path.resolve('src/media/articleReaderPolicy.cjs'));
const {transportAudit}=require(path.resolve(native?'src/services/performance/transportAudit.cjs':'src/performance/transportAudit.cjs'));
test('C23 visible demand advances, leaving viewport demotes and a viewer wins',async()=>{
 const s=createMediaScheduler({limit:1,live:()=>true});
 let release,stopped=0;const starts=[];
 const gate=new Promise(r=>release=r),first=s.schedule(1,'busy',0,()=>gate);
 const jobs=['old','left','visible','viewer'].map(id=>s.schedule(1,id,0,()=>starts.push(id)));
 const observe=id=>{let mark;const stop=s.watch(1,id,fn=>{mark=fn;return ()=>stopped++});mark(true);return {mark,stop};};
 const a=observe('left'),b=observe('visible'),other=observe('visible');
 a.mark(false);other.stop();s.promote(1,'viewer',3);
 release();await Promise.all([first,...jobs]);b.mark(true);b.stop();
 assert.deepEqual(starts,['viewer','visible','old','left']);assert.equal(stopped,3);
});
test('C23 close detaches queued observers and ignores stale generations',async()=>{
 const s=createMediaScheduler({limit:1,live:()=>true});let closed=0;
 const first=s.schedule(1,'busy',0,()=>true);
 const cancelled=assert.rejects(s.schedule(1,'image',0,()=>assert.fail()),/SCOPE_CHANGED/);
 let stale=false;s.watch(0,'image',()=>{stale=true});
 s.watch(1,'image',()=>()=>closed++);s.cancel();await Promise.all([first,cancelled]);
 assert.equal(closed,1);assert(!stale);
});
test('C23 warm reports leave absent startup metrics unmeasured',()=>{
 const group=transportAudit([1,2].map(n=>({metric:'apiCompleted',attemptId:n,action:'readArticleMedia',durationMs:400,serverTiming:{totalMs:300,phases:n===1?{runtimeInit:{ms:140},firebaseInit:{ms:40}}:{}}}))).groups[0];
 assert.equal(group.startup.runtimeInit.count,1);assert.equal(group.startup.firebaseInit.medianMs,40);assert.equal(group.startup.handlerModules.maxMs,null);
});
test('C23 reader advances visible image within the existing three slots',async()=>{
 const {createArticleReaderCache}=require(path.resolve(native?'src/features/learning':'src/learning','articleReaderCache.cjs'));
 const ids=Array.from('abcdef',c=>c.repeat(64)),starts=[],pending=[];
 const reader=createArticleReaderCache(b=>new Promise(resolve=>{
  starts.push(b.assetId);pending.push(()=>resolve({dataUrl:'data:image/jpeg;base64,YQ=='}));
 }),ids[5],1,{limit:3,preferBlob:false});
 const jobs=ids.slice(0,5).map(id=>reader(id));
 let detached=0;
 reader.watchQueued(ids[4],mark=>{mark(true);return ()=>detached++});
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 await tick();assert.equal(starts.length,3);pending.shift()();await tick();
 assert.equal(starts[3],ids[4]);assert.equal(detached,1);
 while(pending.length){pending.shift()();await tick();}
 await Promise.all(jobs);assert.equal(starts[4],ids[3]);
 assert.equal(reader.stats().queueTiming.advanced,1);
 assert.equal(reader.stats().queueTiming.visibleStarts,1);reader.close();
});
