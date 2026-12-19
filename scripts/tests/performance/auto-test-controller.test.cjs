'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createAutoTestController,navigateNativeTab}=require('../../../src/services/performance/autoTestController.cjs');
const routes=['home','moments','planner','family','play'].map(id=>({id,path:'/'+id,href:'/(tabs)/'+id}));
function harness({stuck=false,unexpected=false,delays=[],readListenerSnapshot}={}){
 let now=0,traceFinished=0,discarded=0,foreground=true;
 const actions=[];
 const controller=createAutoTestController({clock:()=>now,sleep:async ms=>{now+=ms;},timeoutMs:150,settleMs:10});
 const origin={id:'inspector',path:'/developer-inspector',href:'/developer-inspector'};
 let context={readStackDepth:()=>2,readListenerSnapshot,scope:'private-scope',platform:'web',path:origin.path,origin,routes,foreground:()=>foreground,
  navigate:href=>{now+=delays[actions.length]??0;actions.push(href);if(stuck)return;context={...context,path:unexpected?'/other':href.replace('/(tabs)','')};controller.configure(context);},
  startTrace:()=> 'trace',finishTrace:(id,drop)=>{assert.equal(id,'trace');traceFinished++;if(drop)discarded++;return drop?null:{events:[]};}};
 controller.configure(context);
 const done=()=>new Promise(resolve=>{if(!controller.snapshot().running)return resolve();const unsub=controller.subscribe(()=>{if(!controller.snapshot().running){unsub();resolve();}});});
 return {controller,actions,done,elapsed:()=>now,scopeChange:()=>controller.configure({...context,scope:'other-scope'}),background:()=>{foreground=false;},trace:()=>({traceFinished,discarded})};
}
test('five cycles use actual route acknowledgements, return and preserve benchmark evidence',async()=>{
 const h=harness();assert.equal(h.controller.start({benchmarkStages:[{id:'baseline'}]}),true);assert.equal(h.controller.start(),false);await h.done();
 const s=h.controller.snapshot();assert.equal(s.completed,25);assert.equal(s.report.navigation.status,'MEASURED');assert.equal(s.report.navigation.returned,true);assert.equal(h.actions.length,26);assert.deepEqual(h.actions.slice(0,5),routes.map(r=>r.href));assert.equal(s.report.benchmarkStages[0].id,'baseline');assert(!JSON.stringify(s).includes('private-scope'));assert.equal(s.report.navigation.evidence,'committed-path-only');
});
test('route timeout never reports successful completion',async()=>{const h=harness({stuck:true});assert(h.controller.start());await h.done();assert.equal(h.controller.snapshot().report.navigation.status,'FAIL');assert.equal(h.controller.snapshot().report.navigation.reason,'ROUTE_TIMEOUT');assert.equal(h.controller.snapshot().completed,0);});
test('unexpected route is never hijacked',async()=>{const h=harness({unexpected:true});assert(h.controller.start());await h.done();assert.equal(h.actions.length,1);assert.equal(h.controller.snapshot().report.navigation.reason,'UNEXPECTED_ROUTE');});
test('scope transition purges report and owned recorder and stops navigation',async()=>{const h=harness();assert(h.controller.start());h.scopeChange();await Promise.resolve();await Promise.resolve();assert.equal(h.controller.snapshot().report,null);assert.equal(h.controller.snapshot().running,false);assert.equal(h.trace().discarded,1);assert.equal(h.actions.length,1);});
test('background blocks rather than marks a false pass',async()=>{const h=harness();assert(h.controller.start());h.background();await h.done();assert.equal(h.controller.snapshot().report.navigation.status,'BLOCKED');assert.equal(h.controller.snapshot().report.navigation.returned,false);});
test('cancel stops subsequent navigation',async()=>{const h=harness();assert(h.controller.start());h.controller.cancel();await h.done();assert.equal(h.controller.snapshot().report.navigation.reason,'CANCELLED');assert.equal(h.actions.length,1);});

test('Android source invokes the existing native dock handler and keeps controller at root',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=p=>fs.readFileSync(path.resolve(__dirname,'../../..',p),'utf8');
 const root=read('src/app/_layout.tsx'),dock=read('src/app/(tabs)/_layout.tsx'),host=read('src/services/performance/AutoTestRoot.tsx');
 assert.match(root,/<AutoTestRoot enabled=\{allowFamilyRoutes&&!familyTransition\}/);
 assert.match(dock,/registerNativeAutoTestDock\(\{/);
 assert.match(dock,/persistentTabBarController\.press\(safeIndex\)/);
 assert.match(host,/await navigateNativeTab\(/);
 assert.match(dock,/tabRuntime\.getSnapshot\(commit\.tab\)/);
 assert.match(dock,/this\.navigation\?\.isFocused\(\)/);
 assert.match(host,/learningSessionEpoch/);
 assert.match(host,/AppState\.currentState==='active'/);
 assert.match(host,/path:'\/',href:'\/\(tabs\)'/);
 assert.match(host,/path:'\/developer-tools',href:'\/\(internal\)\/developer-tools'/);
});

function nativeHarness({missingDock=false,prevented=false,neverLive=false,interrupt=false}={}){
 let now=0,path='/developer-tools',inTabs=false,active='home',focused=false,live=false,allowed=true,pending=null;
 const calls=[];
 const nativeRoutes=[{id:'home',path:'/',href:'/(tabs)'},...routes.slice(1)];
 const origin={id:'inspector',path:'/developer-tools',href:'/developer-tools'};
 const controller=createAutoTestController({clock:()=>now,sleep:async ms=>{now+=ms;},timeoutMs:1000,settleMs:0});
 const bridge={snapshot:()=>({tab:active,focused,live}),press:tab=>{
  calls.push(tab);if(prevented)return {prevented:true,navigated:false};
  pending=tab;live=false;return {prevented:false,navigated:true};
 }};
 const options={target:nativeRoutes[1],origin,routes:nativeRoutes,readRoute:()=>({path,inTabs}),readDock:()=>missingDock?null:bridge,openRoute:href=>{calls.push(href);},guard:()=>allowed,clock:()=>now,timeoutMs:600,
  sleep:async ms=>{now+=ms;if(interrupt){allowed=false;return;}
   if(!inTabs&&now>=75){inTabs=true;path='/';focused=true;active='home';}
   if(pending){active=pending;path=nativeRoutes.find(r=>r.id===active).path;pending=null;return;}
   if(!neverLive&&now>=225)live=true;
  }};
 return {options,calls,controller,clock:()=>now};
}
test('native entry resumes actual last tab then waits for focus/lifecycle before one dock press',async()=>{
 const h=nativeHarness();await navigateNativeTab(h.options);
 assert.deepEqual(h.calls,['/(tabs)','moments']);assert(h.clock()>=300);
});
test('native dock absent or not live blocks without fake success or repeated press',async()=>{
 for(const options of [{missingDock:true},{neverLive:true}]){
  const h=nativeHarness(options);await assert.rejects(navigateNativeTab(h.options),/NATIVE_DOCK_TIMEOUT/);assert.deepEqual(h.calls,['/(tabs)']);
 }
});
test('native prevented press is terminal and never retried',async()=>{
 const h=nativeHarness({prevented:true});await assert.rejects(navigateNativeTab(h.options),/NATIVE_TAB_PREVENTED/);assert.deepEqual(h.calls,['/(tabs)','moments']);
});
test('native scope or foreground interrupt prevents further actions',async()=>{
 const h=nativeHarness({interrupt:true});await assert.rejects(navigateNativeTab(h.options),/NATIVE_DRIVER_ABORTED/);assert.deepEqual(h.calls,['/(tabs)']);
});
test('native route commit without lifecycle ready times out after exactly one press',async()=>{
 const h=nativeHarness();const original=h.options.readDock;
 h.options.readDock=()=>{const b=original();return {...b,snapshot:()=>{const s=b.snapshot();return {...s,live:s.tab==='moments'?false:s.live};}};};
 await assert.rejects(navigateNativeTab(h.options),/NATIVE_TAB_COMMIT_TIMEOUT/);assert.deepEqual(h.calls,['/(tabs)','moments']);
});

test('C10 tab latency uses numerical nearest ranks, with measured zero and separate tab samples',async()=>{
 const samples=[0,100,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24];
 const h=harness({delays:samples});
 assert(h.controller.start());await h.done();
 const m=h.controller.snapshot().report.navigation.tabLatency;
 assert.deepEqual([m.samples,m.excluded,m.p50Ms,m.p95Ms],[25,0,13,24]);
 assert.deepEqual(m.byTab[0],{tab:'home',samples:5,excluded:0,p50Ms:10,p95Ms:20});
 assert.equal(m.byTab[1].p95Ms,100);
 assert.equal(m.byTab.length,5);
});
test('C10 failed first attempt leaves both percentiles unmeasured',async()=>{
 const h=harness({stuck:true});assert(h.controller.start());await h.done();
 const m=h.controller.snapshot().report.navigation.tabLatency;
 assert.deepEqual([m.planned,m.attempted,m.samples,m.excluded,m.p50Ms,m.p95Ms],[25,1,0,1,null,null]);
 assert.equal(m.byTab[0].p50Ms,null);
});

test('C14 native audit distinguishes idle entries at return from settled entries',async()=>{
 let n=0;
 const h=harness({readListenerSnapshot:()=>({active:n++?0:3,idle:n===1?3:0,subscribers:0,suspended:0})});
 h.controller.start();await h.done();
 const r=h.controller.snapshot().report.listenerLifecycle;
 assert.equal(r.status,'MEASURED');assert.equal(r.atReturn.idle,3);
 assert.equal(r.afterSettle.active,0);assert.equal(r.settleMs,2000);
});

test('C18 reuses verified leading previews, invalidates on mutation and checks proof again',async()=>{
 const c=require('../../../src/features/learning/articleCatalogSession.cjs');
 const {createArticleReaderCache}=require('../../../src/features/learning/articleReaderCache.cjs');
 const id='1'.repeat(64),a={articleId:'a'.repeat(64),articleRevision:1,coverMediaId:null},e={mediaIds:[id]};
 const proof=[{assetId:id,bytes:3,format:'png'}];let calls=0;
 c.setArticleCatalogScope('u','f','t');
 try{
  const feed=c.getCatalogFeed('u','f','family');
  const open=async m=>{
   const warm=c.createWarmReaderHandle(feed,a,e,m);
   const load=createArticleReaderCache(async()=>{calls++;return {imageBytes:{format:'png',data:Uint8Array.of(0,0,0)}};},a.articleId,1,{warm,limit:3});
   assert.equal(await load(id),'data:image/png;base64,AAAA');load.close();return load.conversionStats().calls;
  };
  assert.equal(await open(),1);assert.equal(await open(proof),0);assert.equal(calls,1);
  assert.equal(await open([]),1);assert.equal(calls,2);
  c.invalidateArticleCatalog();assert.equal(await open(proof),1);assert.equal(calls,3);
 }finally{c.setArticleCatalogScope(null,null);}
});
test('C18 server samples are bounded and never export raw moment documents',async()=>{
 const {runMomentFeedAudit}=require('../../../src/services/performance/momentFeedAudit.cjs');
 const d=await runMomentFeedAudit({guard:()=>true,read:async()=>({pageCount:1,familyVisibleCount:1,fetchMs:1,totalMs:1,normalizeMs:0,fromCache:false,private:'sensitive'})});
 assert.equal(d.cases[0].metrics.samples.length,3);assert(!JSON.stringify(d).includes('sensitive'));
});

require('node:test')('C26 reminder preferences and per-load membership isolation',async()=>{
 const assert=require('node:assert/strict');
 const {memberForLoad,reminderPlan}=require('../../../src/services/performance/notificationPlan.cjs');
 for(let bits=0;bits<16;bits++){
  const prefs={birthdays:!!(bits&1),memorials:!!(bits&2),events:!!(bits&4),onThisDay:!!(bits&8)};
  for(const discovery of [false,true]) assert.deepEqual(reminderPlan(prefs,discovery),{calendar:!!(bits&7),history:!!(bits&8)&&discovery});
 }
 let calls=0;
 const create=()=>memberForLoad('h','u',async()=>++calls);
 const read=create();
 await assert.rejects(read('other','u'));await assert.rejects(read('h','other'));assert.equal(calls,0);
 assert.deepEqual(await Promise.all([read('h','u'),read('h','u')]),[1,1]);
 const denied=memberForLoad('h','u',async()=>{calls++;throw Error('denied')});
 await Promise.all([assert.rejects(denied('h','u')),assert.rejects(denied('h','u'))]);
 assert.equal(await create()('h','u'),3);
});
require('node:test')('C26 coverage separates first, repeated, static and unavailable observations',()=>{
 const assert=require('node:assert/strict');
 const {auditParity}=require('../../../src/services/performance/auditParity.cjs');
 const sample=(tab,state,dataStateMs)=>({status:'MEASURED',tab,readiness:{state,dataStateMs}});
 const data=auditParity([sample('moments','ready',700),sample('moments','cached',0),sample('moments','error',99),sample('play','static',200),sample('private-name','ready',2)]).screenCoverage;
 assert.equal(data.screens.length,8);assert.ok(!JSON.stringify(data).includes('private-name'));
 const row=tab=>data.screens.find(r=>r.tab===tab);
 assert.equal(row('moments').firstDataMs,700);assert.equal(row('moments').repeatMedianMs,0);
 assert.equal(row('moments').errors,1);assert.equal(row('play').firstDataMs,null);assert.equal(row('notifications').repeatMedianMs,null);
});

test('C27 measurement separates initial, switches, extra and missing events',()=>{
 const {measurementV1}=require("../../../src/services/performance/auditParity.cjs");
 const rows=Array.from({length:28},(_,i)=>({tab:i<25?'home':'notifications',status:'MEASURED',routeAckMs:40,liveReadyMs:300,readiness:{status:'MEASURED',state:'ready',focusEffectMs:385,frameOpportunityMs:390,dataStateMs:385},measurementEvents:{focusEventMs:310}}));
 rows[2]={tab:'home',status:'FAIL'};
 rows[3]={tab:'home',status:'MEASURED',readiness:{status:'UNMEASURED'}};
 const a=measurementV1(rows,'android',28),w=measurementV1(rows,'web',28);
 assert.equal(a.initial.attempted,1);assert.equal(a.switches.attempted,24);assert.equal(a.extra.attempted,3);
 assert.equal(a.switches.failed,1);assert.equal(a.switches.unmeasured,1);
 assert.equal(a.samples[0].focusObservationLagMs,75);assert.equal(a.samples[0].nativeLiveObservedMs,300);
 assert.equal(w.samples[0].nativeLiveObservedMs,null);assert.equal(a.samples[3].routeAckMs,null);
 assert.equal(a.samples[0].physicalPaintMs,null);assert.equal(measurementV1([], 'web',28).switches.notAttempted,24);
});

test('C27 visit fences stale timers, same-tab retries, scope changes and static counts',()=>{
 const {createTabSession}=require('../../../src/services/performance/tabSession.cjs');
 const {measurementV1}=require('../../../src/services/performance/auditParity.cjs');
 let now=0;const t=createTabSession(()=>now);t.bind('scope','android');
 const old=t.observe('scope','family',0);t.observe('scope','home',0);
 const v=t.observe('scope','family',0);now=300;
 t.mark(old,'nativeLiveEventMs');assert.deepEqual(v.marks,{});
 assert.equal(t.capture('family','wrong'),null);
 t.mark(v,'nativeLiveEventMs');now++;t.mark(v,'nativeLiveEventMs');
 const row={tab:'family',status:'MEASURED',durationMs:305,measurementEvents:v.marks,readiness:{state:'static',status:'MEASURED'}};
 const a=measurementV1([row],'android');
 assert.equal(a.samples[0].nativeLiveEventMs,300);assert.equal(a.samples[0].driverDurationMs,305);
 assert.equal(a.initial.states.static,1);assert.equal(a.initial.states.ready,0);
 assert.equal(measurementV1([row],'web').samples[0].nativeLiveEventMs,null);
 t.bind(null,'android');t.mark(v,'firedMs');assert.equal(v.marks.firedMs,undefined);
});

test('C27 overlapping caller durations, redaction, dropped records and discard',async()=>{
 const {createNotificationTiming,observeRead}=require('../../../src/services/performance/notificationTiming.cjs');
 let now=100;const audit=createNotificationTiming(()=>now),a=audit.load();
 const total=a.begin('total');let resolve;const value=new Promise(r=>{resolve=r;});
 assert.equal(observeRead(a,'shared',()=>value),value);
 now+=5;const rejected=Object.assign(Error('private-message'),{code:'permission-denied'});
 const err=Promise.reject(rejected);
 assert.equal(observeRead(a,'personal',()=>err),err);
 await assert.rejects(err,e=>e===rejected);
 now+=10;resolve('private-body');await value;total('partial');
 const b=audit.load();b.point('private-id');for(let i=0;i<130;i++)b.point('history','skipped');
 const result=audit.finish();
 assert.equal(result.status,'PARTIAL');assert.equal(result.records.length,128);assert.equal(result.dropped,5);
 assert.deepEqual(result.records.slice(0,3).map(x=>x.elapsedMs),[15,15,0]);
 assert.equal(result.records[2].outcome,'denied');assert.equal(result.records[3].load,2);
 assert(!JSON.stringify(result).includes('private'));assert.equal(result.queueWaitMs,null);
 assert.equal(a.begin('history'),undefined);
 const other=createNotificationTiming(),stale=other.load();other.finish(true);
 assert.equal(stale.begin('shared'),undefined);assert.equal(other.finish(),undefined);
 const broken=createNotificationTiming(()=>{throw Error('clock');});
 let calls=0;const read=()=>{calls++;return value;};
 assert.equal(observeRead(undefined,'shared',read),value);
 assert.equal(observeRead(broken.load(),'shared',read),value);await value;
 assert.equal(calls,2);assert.equal(broken.finish().status,'PARTIAL');
});

test('C27 measurement preserves nearest rank and reports only fixed predicates',()=>{
 const {measurementV1}=require('../../../src/services/performance/auditParity.cjs');
 const rows=['home','moments','planner','family','play','learning','garden','notifications','private'].map((tab,i)=>({tab,status:'MEASURED',routeAckMs:i,readiness:{status:'PARTIAL',state:'loading',focusEffectMs:4},measurementEvents:{focusEventMs:5}}));
 const report=measurementV1(rows,'web',28);
 assert.equal(report.switches.route.p50Ms,4);assert.equal(report.switches.route.p95Ms,8);
 assert.equal(report.samples[0].focusObservationLagMs,null);assert.equal(report.samples[8].predicate,null);
 assert.equal(new Set(report.samples.slice(0,8).map(s=>s.predicate)).size,8);
 assert(!JSON.stringify(report).includes('private'));
});

test('C27 Android 32 plans, coalesced member demand, rejection and fresh retry',async()=>{
 const {reminderPlan,memberForLoad}=require('../../../src/services/performance/notificationPlan.cjs');
 const {observeRead,createNotificationTiming}=require('../../../src/services/performance/notificationTiming.cjs');
 for(let mask=0;mask<16;mask++)for(const discovery of [false,true]){
  const audit=createNotificationTiming(),timing=audit.load(),calls=[];
  const plan=reminderPlan({birthdays:!!(mask&1),memorials:!!(mask&2),events:!!(mask&4),onThisDay:!!(mask&8)},discovery);
  for(const phase of ['calendar','history']){
   if(plan[phase])await observeRead(timing,phase,async()=>calls.push(phase));
   else timing.point(phase,'skipped');
  }
  assert.deepEqual(calls,[...(mask&7?['calendar']:[]),...(discovery&&mask&8?['history']:[])]);
  assert.equal(audit.finish().records.length,2);
 }
 let calls=0;const timing=createNotificationTiming().load();
 const fresh=()=>memberForLoad('h','u',async()=>{if(++calls===1)throw Error('offline');return calls;});
 const member=fresh(),read=()=>observeRead(timing,'memberDemand',()=>member('h','u'));
 const first=read();assert.equal(first,read());await assert.rejects(first,/offline/);
 assert.equal(await fresh()('h','u'),2);
});

test('three full audit rounds keep independent results and survive inspector remounts',async()=>{
 let now=0,ctx,visits=0;
 const origin={id:'inspector',path:'/developer-inspector',href:'/developer-inspector'};
 const auditRoutes=['learning','garden','notifications'].map((id,i)=>{
  const path=['/learning-library','/learning-articles','/notifications'][i];
  return {id,path,href:path+(i===1?'?garden=1':'')};
 });
 const c=createAutoTestController({clock:()=>now,sleep:async ms=>{now+=ms;},settleMs:0});
 ctx={scope:'private-scope',platform:'android',extended:true,path:origin.path,origin,routes,auditRoutes,foreground:()=>true,
  readReadiness:()=>({token:visits,state:'ready',frameOpportunity:true}),runReaderAudit:async()=>({status:'MEASURED',passes:[{},{}]}),
  navigate:href=>{visits++;ctx={...ctx,path:href.split('?')[0].replace(/\/\([^)]+\)/g,'')};c.configure(ctx);},
  startTrace:()=>String(visits),finishTrace:()=>null};
 c.configure(ctx);
 assert(c.beginSeries());assert(!c.beginSeries());
 for(let i=0;i<3;i++){
  const prior=c.snapshot().series;
  assert.equal(prior.phase,'waiting');assert.equal(prior.runs.length,i);
  const ticket=c.claimSeries(prior);assert(ticket);assert.equal(c.claimSeries(prior),null);
  assert(c.start({benchmarkStages:[{id:'round'+i}],attemptId:c.prepare?.('production-audit')}));
  c.finishLaunch(ticket);
  while(c.snapshot().running)await new Promise(r=>setImmediate(r));
  assert.equal(c.snapshot().series.runs.length,i+1);
 }
 const result=c.snapshot().series;
 assert.equal(visits,87);assert.equal(result.phase,result.runs.every(r=>r.runStatus==='COMPLETE')?'complete':'partial');
 assert.equal(c.claimSeries(result),null);
 assert.deepEqual(result.runs.map(r=>r.navigation.steps.length),[28,28,28]);
 assert.deepEqual(result.runs.map(r=>r.benchmarkStages[0].id),['round0','round1','round2']);
 assert(!JSON.stringify(result).includes('private-scope'));
 c.disconnect();assert.equal(c.snapshot().series,undefined);
});
test('series refuses stale launches and stops on interruption or a failed recorder',async()=>{
 const h=harness(),c=h.controller;
 c.beginSeries();const stale=c.snapshot().series;h.scopeChange();assert.equal(c.claimSeries(stale),null);
 c.beginSeries();const ticket=c.claimSeries(c.snapshot().series);c.finishLaunch(ticket);
 assert.equal(c.snapshot().series.phase,'partial');
 c.beginSeries();c.finishLaunch(ticket);assert.equal(c.snapshot().series.phase,'waiting');
 c.stopSeries();assert.equal(c.snapshot().series.phase,'partial');
 c.beginSeries();h.background();assert.equal(c.claimSeries(c.snapshot().series),null);
 assert.equal(c.snapshot().series.phase,'partial');
});
test('navigation failure ends a series after the first report',async()=>{
 const h=harness({stuck:true}),c=h.controller;c.beginSeries();c.claimSeries(c.snapshot().series);
 assert(c.start());await h.done();assert.equal(c.snapshot().series.phase,'partial');
 assert.equal(c.snapshot().series.runs.length,1);
});
test('series stop cancels active navigation without launching a second round',async()=>{
 const h=harness(),c=h.controller;
 assert(c.beginSeries());const ticket=c.claimSeries(c.snapshot().series);
 assert(c.start());c.stopSeries();await h.done();c.finishLaunch(ticket);
 assert.equal(c.snapshot().report.navigation.reason,'CANCELLED');
 assert.equal(c.snapshot().series.phase,'partial');
 assert.equal(c.snapshot().series.runs.length,0);
 assert.equal(h.actions.length,1);
});

test('C29 control series runs only 25 tab steps each and records stack depth without route data',async()=>{
 const h=harness(),c=h.controller;
 assert(c.beginSeries(true));
 for(let i=0;i<3;i++){
  const prior=c.snapshot().series;
  assert(prior.navigationOnly);
  assert.equal(prior.phase,'waiting');
  const ticket=c.claimSeries(prior);assert(ticket);
  assert(c.start());c.finishLaunch(ticket);await h.done();
  assert.deepEqual(c.snapshot().report.auditStack,{before:2,after:2});
  assert.equal(c.snapshot().report.benchmarkStages.length,0);
 }
 assert.equal(c.snapshot().series.phase,'complete');
 assert.equal(h.actions.length,78);
 assert.deepEqual(c.snapshot().series.runs.map(r=>r.navigation.steps.length),[25,25,25]);
 assert(!JSON.stringify(c.snapshot().series).includes('private-scope'));
});

test('C29 root adapter returns to the existing inspector and leaves earlier screens intact',async()=>{
 const {stripTypeScriptTypes}=require('node:module');
 const source=require('node:fs').readFileSync('src/services/performance/AutoTestRoot.tsx','utf8');
 const root=source.slice(source.indexOf('const origin=')).replaceAll('export function','function');
 const code=stripTypeScriptTypes(root);
 const stack=['original','/(internal)/developer-tools'];
 let ctx;
 const router={navigate:v=>stack.push(v),push:v=>stack.push(v),dismissTo:v=>{
  const index=stack.lastIndexOf(v);assert(index>=0);stack.splice(index+1);
 }};
 const env={useNavigationContainerRef:()=>({current:{getRootState:()=>({routes:stack})}}),
  usePathname:()=>'/developer-tools',useRouter:()=>router,useSegments:()=>[],useAuth:()=>({}),useSession:()=>({}),
  useLayoutEffect:f=>f(),useEffect:()=>{},useRef:current=>({current}),tabSession:{bind(){},route(){}},
  webPilot:{enter(){},verify(){}},autoTestController:{configure:value=>{ctx=value;}},
  auditRoutes:[{href:'/(activity)/(notifications)/notifications'}],
  navigateNativeTab:async options=>options.openRoute('/(tabs)')};
 Function(...Object.keys(env),code+';AutoTestRoot({enabled:true});')(...Object.values(env));
 for(let i=0;i<3;i++){
  assert.equal(ctx.readStackDepth(),2);
  await ctx.navigate(ctx.routes[0].href,()=>true,()=>{});
  assert.equal(stack.length,3);
  await ctx.navigate('/(activity)/(notifications)/notifications',()=>true,()=>{});
  assert.equal(stack.length,4);
  await ctx.navigate(ctx.origin.href,()=>true,()=>{});
  assert.deepEqual(stack,['original',ctx.origin.href]);
 }
});

test('C29 native fallback preserves validated image bytes across padding and size limits',()=>{
 const {fromDataUrl}=require('../../../src/media/nativeArticleBinary.cjs');
 for(const n of [1,2,3,255,256,257,3072,3073,2097152]){
  const expected=Buffer.alloc(n);
  for(let i=0;i<n;i++)expected[i]=i%256;
  const decoded=fromDataUrl('data:image/jpeg;base64,'+expected.toString('base64'));
  assert.equal(decoded.format,'jpeg');
  assert(Buffer.from(decoded.data).equals(expected));
 }
 for(const invalid of ['','a','AA?=','AB==AZ==',Buffer.alloc(2097153).toString('base64')])
  assert.equal(fromDataUrl('data:image/png;base64,'+invalid),null);
});

test('C29 native image probes release timers on blur and ignore late callbacks',async()=>{
 const {stripTypeScriptTypes}=require('node:module');
 const source=require('node:fs').readFileSync('src/services/performance/DataInspectorPanel.tsx','utf8');
 const body=source.slice(source.indexOf(' const [visible,setVisible]'),source.indexOf(' const runAutomatic='));
 let focus;
 const timers=new Map();
 const env={live:{current:true},useState:()=>[false,()=>{}],useRef:current=>({current}),
  useEffect:()=>{},useFocusEffect:fn=>{focus=fn;},useCallback:fn=>fn,
  setTimeout:fn=>{timers.set(fn,true);return fn;},clearTimeout:fn=>timers.delete(fn)};
 const probe=Function(...Object.keys(env),stripTypeScriptTypes(body)+';return {decode,pending,probeCounts};')(...Object.values(env));
 await assert.rejects(probe.decode('fixture'),/CANCELLED/);
 const blur=focus();
 const pending=probe.decode('fixture');
 const late=probe.pending.current.get(1);
 blur();await assert.rejects(pending,/IMAGE_PROBE_FAILED/);
 late.finish(true);assert.equal(timers.size,0);
 focus();
 const timeout=probe.decode('fixture');
 timers.keys().next().value();await assert.rejects(timeout,/IMAGE_PROBE_FAILED/);
 const ok=probe.decode('fixture');
 probe.pending.current.get(3).finish(true);await ok;
 assert.equal(timers.size,0);assert.equal(probe.pending.current.size,0);
 assert.deepEqual(probe.probeCounts.current,{loaded:1,failed:0,timedOut:1,cancelled:1});
});

const {reading:c30Reading,createReading:createC30Reading}=require('../../../src/services/performance/reading.cjs');
test('C30 keeps 25 foreground dwells out of route latency and rejects incomplete reader evidence',async()=>{
 const h=harness(),c=h.controller;
 c30Reading.bind('fixture');
 try{
  assert.equal(c.beginSeries(true,true),false);
  assert(c.beginSeries(false,true));assert(c30Reading.paced());
  assert(c.claimSeries(c.snapshot().series));assert(c.start());await h.done();
  assert.equal(h.elapsed(),600000);
  const series=c.snapshot().series;
  assert.equal(series.phase,'partial');assert.equal(series.runs[0].runStatus,'PARTIAL');
  assert.equal(series.runs[0].navigation.tabLatency.p50Ms,0);
  assert.equal(c30Reading.paced(),false);
 }finally{c30Reading.bind(null);}
});
test('C30 cancellation releases only its own reader, protects a manual session',async()=>{
 const h=harness(),c=h.controller;
 c30Reading.bind('fixture');
 try{
  c30Reading.start();assert.equal(c.beginSeries(false,true),false);assert.equal(c30Reading.snapshot(),'recording:0');
  c30Reading.reset();assert(c.beginSeries(false,true));c.claimSeries(c.snapshot().series);
  assert(c.start());await Promise.resolve();c.stopSeries();await h.done();
  assert.equal(c.snapshot().series.phase,'partial');assert.equal(c30Reading.snapshot(),'idle:0');
  assert(h.elapsed()<24000);assert.equal(h.actions.length,1);
 }finally{c30Reading.bind(null);}
});
test('C30 reports only observed first entries and visible waits, excluding time away',async()=>{
 let t=0;const r=createC30Reading(()=>t);
 const article={articleId:'private',articleRevision:1,title:'BLOOM TEST C24'};
 const photos=Array.from({length:18},(_,i)=>({mediaId:'secret'+i}));
 r.bind('fixture');r.start(true,true);r.prepare();
 await r.select([article],async()=>({article,ids:photos}));r.begin(article,true);
 const load={stats:()=>({})},close=r.mount(load,article,photos),owner=r.owner(load);
 let show;owner.watch(0,f=>{show=f;return ()=>{};});
 show(true);t=200;show(false);t=2000;show(true);t=2400;owner.loaded(0);
 owner.loaded(1);owner.watch(1,f=>{f(true);return ()=>{};});close();
 const p=r.report().automatic[0];
 assert.equal(p.readyPercent,50);assert.equal(p.unobserved,16);assert.equal(p.maxVisibleWaitMs,600);
 assert.equal(p.visibleWaitOver500ms,1);assert.doesNotMatch(JSON.stringify(p),/secret|private/);
});

test('C30 Android scrolls half a viewport on both opens and closes each probe',async()=>{
 const {registerGarden,runNativeReader}=require('../../../src/services/performance/nativeReaderAudit.cjs');
 let t=0;const visits=[];
 c30Reading.bind('fixture');c30Reading.start(true,true);
 const release=registerGarden('sample',{open:(_,probe)=>{
  Object.assign(probe,{pictures:18,height:100,content:300,scroll:y=>{visits.push(y);if(y===200)for(let i=0;i<18;i++)probe.decoded.add(i);}});
 },close:probe=>{probe.scroll=null;}});
 try{
  const result=await runNativeReader('sample',{},()=>true,{clock:()=>t,sleep:async ms=>{t+=ms;}});
  assert.equal(result.status,'MEASURED');assert.deepEqual(visits,[50,100,150,200,50,100,150,200]);
  assert(t>=16000);assert(result.passes.every(p=>p.closed));
 }finally{release();c30Reading.bind(null);}
});
test('C30 Android HTTP 200 isolates stream and JSON failures without exposing payloads or retrying',async()=>{
 const inspector=require('../../../src/services/performance/dataInspector.cjs');
 const {stripTypeScriptTypes}=require('node:module');
 const source=require('node:fs').readFileSync('src/features/learning/familyDocument/draftRequest.ts','utf8');
 const user={uid:'private',getIdToken:async()=>'secret'};
 let calls=0;
 const env={getAuth:()=>({currentUser:user}),ENV:{momentMediaApiUrl:'https://example.invalid'},
  beginApiAttempt:inspector.beginApiAttempt,readNativeBinaryImage:async()=>{throw Error('secret');},
  expoFetch:async()=>{calls++;return {ok:true,status:200,headers:{get:()=>calls===1?'image/png':'application/json'},json:async()=>({ok:false,code:'SECRET_VALUE'})};}};
 const body=source.slice(source.indexOf('const actions=')).replaceAll('export async function','async function').replaceAll('export function','function');
 const request=Function(...Object.keys(env),stripTypeScriptTypes(body)+';return nativeDraftRequest;')(...Object.values(env));
 inspector.start('android','G1-T05A');
 try{
  for(let n=0;n<2;n++)await assert.rejects(request(user.uid,'private',{action:'readArticleMedia',_clientArticleBinary:true},new AbortController().signal));
  const fake=inspector.beginApiAttempt('readArticleMedia','gateway');fake.response(200);fake.finish(false,'secret',false,'private');
 }finally{inspector.stop();}
 const events=inspector.report().events.filter(e=>e.metric==='apiFailed');
 assert.deepEqual(events.map(e=>e.mediaFailurePhase),['binary-body','json-envelope',undefined]);
 assert.equal(calls,2);assert.doesNotMatch(JSON.stringify(events),/private|secret/i);
 inspector.discard();
});

test('C30 full three-round series preserves six independent reading samples over 30 virtual minutes',async()=>{
 let time=0,ctx,release,token=0;
 const c=createAutoTestController({clock:()=>time,sleep:async ms=>{time+=ms;}});
 const origin={id:'inspector',path:'/developer-inspector',href:'/developer-inspector'};
 const article={articleId:'private',articleRevision:2,title:'BLOOM TEST C24'};
 const photos=Array.from({length:18},(_,i)=>({mediaId:'secret'+i}));
 const pass=()=>{
  c30Reading.begin(article,true);
  const load={stats:()=>({})},close=c30Reading.mount(load,article,photos),owner=c30Reading.owner(load);
  photos.forEach((_,i)=>{owner.loaded(i);owner.watch(i,f=>{f(true);return ()=>{};});});close();
 };
 const auditRoutes=[{id:'learning',path:'/learning-library',href:'/learning-library'},{id:'garden',path:'/learning-articles',href:'/learning-articles?garden=1'},{id:'notifications',path:'/notifications',href:'/notifications'}];
 const trace={counts:{apiFailed:0,apiAttempt:0,apiCompleted:0}};
 ctx={scope:'fixture',origin,path:origin.path,platform:'android',routes,auditRoutes,extended:true,foreground:()=>true,
  startTrace:()=>'trace',finishTrace:()=>trace,readListenerSnapshot:()=>({active:4,subscribers:4}),
  readReadiness:()=>({token,state:'ready',frameOpportunity:true}),
  runReaderAudit:async()=>{pass();pass();return {status:'MEASURED'};},
  navigate:href=>{
   const path=href.split('?')[0].replace(/\/\([^)]+\)/g,'');
   ctx={...ctx,path};token++;c.configure(ctx);
   const {tabReadiness}=require('../../../src/services/performance/tabReadiness.cjs');
   const tab=c.snapshot().step?.tab,sample=c.sampleId();
   tabReadiness.frame(sample,tab,tabReadiness.commit(sample,tab,'ready'));
   if(tab==='garden'){
    release?.();release=require('../../../src/services/performance/nativeReaderAudit.cjs').registerGarden(sample,{
     open:(_,probe)=>{pass();Object.assign(probe,{height:100,content:100,pictures:18,scroll:()=>{},decoded:new Set(photos)});},
     close:probe=>{probe.scroll=null;}
    });
   }
  }};
 c30Reading.bind('fixture');c.configure(ctx);
 try{
  assert(c.beginSeries(false,true));
  for(let n=0;n<3;n++){
   assert(c.claimSeries(c.snapshot().series));c30Reading.prepare();
   await c30Reading.select([article],async()=>({article,ids:photos}));
   assert(c.start({ fixture:article,benchmarkStages:[{}],benchmarkInspector:trace}));
   await new Promise(resolve=>{const unsub=c.subscribe(()=>{if(!c.snapshot().running){unsub();resolve();}});});
  }
  const series=c.snapshot().series;
  assert.equal(series.runs.length,3);assert.equal(series.phase,'complete');
  assert(time>=1800000);assert.equal(c30Reading.snapshot(),'idle:0');
  for(const run of series.runs){
   assert.equal(run.navigation.steps.length,28);assert.equal(run.readingExperience.automatic.length,2);
   assert(run.readingExperience.automatic.every(p=>p.readyPercent===100));
  }
  assert.doesNotMatch(JSON.stringify(series),/secret|private/);
 }finally{release?.();c.disconnect();c30Reading.bind(null);}
});
