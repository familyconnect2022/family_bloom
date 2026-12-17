'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const native=require('node:fs').existsSync('ANDROID_SOURCE_MANIFEST.json');
const {createReading}=require(path.resolve(native?'src/services/performance/reading.cjs':'src/performance/reading.cjs'));
const article={articleId:'private',articleRevision:2,title:'BLOOM TEST C24'},photos=Array.from({length:18},(_,i)=>({mediaId:'secret'+i}));
const load={stats:()=>({queueTiming:{samples:1}})};
test('C24 manual and automatic passes share a revision without leaking any identities',async()=>{
 let time=0;const s=createReading(()=>time);
 s.bind('private');s.start();s.begin(article);time=125;
 const close=s.mount(load,article,photos),o=s.owner(load);let show,stop=0;
 o.watch(0,fn=>{show=fn;return ()=>stop++});
 show(true);time=170;show(false);time=200;show(true);time=225;o.loaded(0);
 o.bytes('secret0',150);o.bytes('secret1',200);close();assert.equal(stop,1);
 s.stop();s.prepare();
 const sel=await s.select([],async a=>{assert.equal(a.articleRevision,2);return {article,ids:photos};});
 assert.ok(sel.chosen);s.begin(article,true);s.mount(load,article,photos)();
 const r=s.report();assert.equal(r.automatic.length,1);assert.equal(r.manual[0].openMs,125);
 assert.equal(r.manual[0].bytesOutsideObservedBody,200);assert.equal(r.manual[0].maxVisibleWaitMs,70);
 assert.equal(r.manual[0].images[0].visits,2);
 assert.doesNotMatch(JSON.stringify(r),/private|secret|BLOOM TEST|articleId/);
 s.bind(null);assert.equal(s.report(),null);
});
test('C24 refuses missing, ambiguous or changed fixtures and releases observers on logout',async()=>{
 const s=createReading();s.bind('scope');s.start(true);
 for(const rows of [[],[article,article],[{...article,title:'Other'}]]){
  assert.equal((await s.select(rows,()=>assert.fail())).chosen,null);
 }
 assert.equal((await s.select([article],async()=>({article:{...article,articleRevision:3},ids:photos}))).chosen,null);
 s.start();s.begin(article);assert.equal(s.mount(load,{...article,title:'Other'},photos),undefined);
 assert.equal(s.mount(load,article,photos.slice(1)),undefined);
 s.mount(load,article,photos);let stops=0;s.owner(load).watch(1,()=>()=>stops++);
 s.bind('different');assert.equal(stops,1);assert.equal(s.owner(load),undefined);
});
