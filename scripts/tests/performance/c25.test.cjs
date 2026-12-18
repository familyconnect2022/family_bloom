'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const native=require('node:fs').existsSync('ANDROID_SOURCE_MANIFEST.json');
const {createReadAhead}=require(path.resolve('src/media/articleReaderPolicy.cjs'));
const {createArticleReaderCache}=require(path.resolve(native?'src/features/learning':'src/learning','articleReaderCache.cjs'));
const ids=Array.from({length:20},(_,n)=>n.toString(16).padStart(64,'0'));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('C25 stationary reader admits eight small pictures gradually, leaving capacity, pausing on viewer and background',async()=>{
 let timer,active=0,peak=0,saveData=false;
 const starts=[],pending=[];
 const plan=createReadAhead({live:()=>true,stats:()=>({active,queued:0,bytes:0}),limit:()=>3,
  network:()=>({connection:{saveData}}),schedule:f=>(timer=f,1),unschedule:()=>timer=null});
 const step=async()=>{const f=timer;timer=null;f?.();await tick();};
 const rows=ids.slice(0,18).map((id,i)=>plan.register(i,id,ahead=>{
  starts.push(i);peak=Math.max(peak,++active);return new Promise(resolve=>pending.push(()=>{active--;resolve();}));
 }));
 plan.pause(true);await step();assert.equal(starts.length,0);
 plan.pause(false);plan.viewing(1);await step();assert.equal(starts.length,0);
 plan.viewing(-1);await step();assert.deepEqual(starts,[0,1]);
 while(pending.length){pending.shift()();await tick();await step();}
 assert.equal(peak,2);assert.deepEqual(starts,[0,1,2,3,4,5,6,7]);
 rows[1].near();assert.equal(starts.length,8);
 rows[15].near();assert.equal(starts.at(-1),15);
 saveData=true;await step();assert.equal(starts.length,9);
 plan.clear();pending.shift()();await tick();assert.equal(timer,null);
});
function setup(){
 const starts=[],pending=new Map(),signals=new Map();
 const load=createArticleReaderCache(body=>new Promise((resolve,reject)=>{
  starts.push(body.assetId);signals.set(body.assetId,body._clientArticleSignal);
  body._clientArticleSignal?.addEventListener('abort',()=>reject(Error('aborted')));
  pending.set(body.assetId,()=>resolve({dataUrl:'data:image/png;base64,AAAA'}));
 }),ids[19],1,{limit:3});
 const use=(i,viewer=false)=>native?load(ids[i],false,viewer?1:0):load.acquire(ids[i],false,viewer?1:0);
 const finish=async()=>{for(let n=0;n<12;n++){await tick();for(const done of pending.values())done();}};
 return {load,use,starts,pending,signals,finish};
}
test('C25 closing queued viewer removes only its job, next viewer wins over older work',async()=>{
 const {load,use,starts,pending,finish}=setup();
 const jobs=[0,1,2,3].map(i=>use(i));
 const close=load.focus(ids[4]),cancelled=assert.rejects(use(4,true),/VIEWER_CLOSED/);
 close();await cancelled;assert.equal(load.stats().queued,1);
 const leave=load.focus(ids[5]);jobs.push(use(5,true));
 pending.get(ids[0])();await tick();assert.equal(starts[3],ids[5]);
 await finish();await Promise.all(jobs);leave();load.close();assert(!starts.includes(ids[4]));
});
test('C25 abort sole active viewer and allow a fresh read of the same image',async()=>{
 const {load,use,signals,starts,finish}=setup();
 const close=load.focus(ids[2]),cancelled=assert.rejects(use(2,true),/aborted/);
 await tick();close();assert(signals.get(ids[2]).aborted);
 const next=use(2);await finish();await next;await cancelled;assert.equal(starts.length,2);load.close();
});
test('C25 viewer and inline share work and closing restores queue position in either order',async()=>{
 for(const first of [true,false]){
  const {load,use,starts,signals,finish}=setup();
  const jobs=[0,1,2,3].map(i=>use(i));
  if(!first)jobs.push(use(4));
  const close=load.focus(ids[4]);jobs.push(use(4,true));if(first)jobs.push(use(4));
  close();await finish();await Promise.all(jobs);
  assert.deepEqual(starts,ids.slice(0,5));assert(!signals.get(ids[4])?.aborted);
  await use(4);assert.equal(starts.length,5);load.close();
 }
});
if(!native)test('C25 Web audit revisits the six pictures missed by fast scrolling without extending the deadline',async()=>{
 const {reading}=require(path.resolve('src/performance/reading.cjs'));
 const {runReaderViewAudit}=require(path.resolve('src/performance/productionReaderAudit.cjs'));
 let t=0,handle;
 reading.bind('synthetic');reading.start(true);
 try{
  const result=await runReaderViewAudit({guard:()=>true,clock:()=>t,sleep:async ms=>{t+=ms;},
   open:async()=>{
    const nodes=ids.slice(0,18).map((_,i)=>{
     let visits=0;
     return {scrollIntoView(){visits++;},querySelector:()=>({complete:visits>=(i>=10&&i<16?2:1),naturalWidth:20})};
    });
    handle={element:{isConnected:true,querySelectorAll:()=>nodes},stats:()=>({entries:0,bytes:0,active:0,queued:0,activeObjectUrls:0})};
    return true;
   },view:()=>handle,close:()=>{handle.element.isConnected=false;}});
  assert.equal(result.status,'MEASURED');assert.equal(result.passes.length,2);
  for(const p of result.passes){assert.equal(p.decodedBeforeRecovery,12);assert.equal(p.recoveryVisits,6);assert.equal(p.decoded,18);assert.ok(p.allDecodedMs<30000);}
 }finally{reading.bind(null);}
});
test('C25 active shared viewer stays alive for article while a different isolated viewer can be cancelled',async()=>{
 const {load,use,signals,finish}=setup();
 const leave=load.focus(ids[5]),first=use(5,true);await tick();
 const second=use(5);leave();assert.equal(signals.get(ids[5]).aborted,false);
 await finish();await Promise.all([first,second]);load.close();
});
