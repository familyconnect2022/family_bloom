'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createTabSession}=require(require('node:path').resolve(require('node:fs').existsSync('ANDROID_SOURCE_MANIFEST.json')?'src/services/performance/tabSession.cjs':'src/performance/tabSession.cjs'));
test('C22 measures actual events, separates cache from confirmation, avoids personal data',()=>{
 let t=0;const s=createTabSession(()=>t);assert.equal(s.start(),false);
 s.bind('private-user-scope','web');assert(s.start());assert.equal(s.begin('unlisted','manual'),null);
 s.begin('moments','manual');t=13;s.route('moments');t=15;s.event('moments','effectMs','loading');
 t=16;s.snapshotEvent(true);t=19;s.event('moments','effectMs','cached');t=22;s.event('moments','frameMs');
 t=260;s.snapshotEvent(false);s.stop();
 const r=s.report();assert.equal(r.summary.route.p95Ms,13);
 assert.deepEqual(r.steps[0],{tab:'moments',routeMs:13,effectMs:15,frameMs:22,dataMs:19,state:'cached',cacheSnapshotMs:16,serverSnapshotMs:260});
 assert(!JSON.stringify(r).includes('private-user-scope'));assert.equal(s.comparison([]).manual,r);
 s.bind('other','web');assert.equal(s.report(),null);
});
test('C22 no synthetic samples on rapid switch, lost scope or navigation outside tabs',()=>{
 let t=0;const s=createTabSession(()=>t);s.bind('scope','android');s.start();
 s.begin('play','manual');s.begin('home','manual');s.route('home');s.route(null);s.event('home','effectMs','ready');s.stop('BACKGROUND');
 const r=s.report();assert.equal(r.summary.route.samples,1);assert.equal(r.summary.data.samples,0);assert.equal(r.steps[0].routeMs,null);
 s.start();s.bind(null,'android');assert(!s.active());assert.equal(s.report(),null);
});
test('C22 dock lifecycle and capped manual session',()=>{
 const s=createTabSession();let presses=0;
 const release=s.attach(()=>{presses++;return true});assert(s.select('family'));release();assert(!s.select('family'));assert.equal(presses,1);
 s.bind('u','web');s.start();for(let i=0;i<61;i++)s.begin('play','manual');
 assert.equal(s.report().steps.length,60);assert.equal(s.report().reason,'SAMPLE_LIMIT');
});
test('C22 event wake precedes watchdog, keeps first entry out of repeated switches',async()=>{
 let t=0;const s=createTabSession(()=>t);s.bind('session','web');
 const first=s.begin('home','auto');t=81;s.route('home');s.finishAuto();
 const second=s.begin('moments','auto');const wake=s.wait(1000);
 t=98;s.route('moments');await wake;
 t=108;s.event('moments','effectMs','ready');s.finishAuto();
 const result=s.comparison([{eventTiming:first},{eventTiming:second}]);
 assert.equal(result.automatic.route.p95Ms,81);assert.equal(result.switchesOnly.route.p95Ms,17);
 assert.equal(result.switchesOnly.data.p50Ms,27);assert.equal(result.manual,null);
});
