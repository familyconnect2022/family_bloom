'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createAutoTestController}=require('../../../src/services/performance/autoTestController.cjs');
const routes=['home','moments','planner','family','play'].map(id=>({id,path:'/'+id,href:'/(tabs)/'+id}));
function harness({stuck=false,unexpected=false}={}){
 let now=0,traceFinished=0,discarded=0,foreground=true;
 const actions=[];
 const controller=createAutoTestController({clock:()=>now,sleep:async ms=>{now+=ms;},timeoutMs:150,settleMs:10});
 const origin={id:'inspector',path:'/developer-inspector',href:'/developer-inspector'};
 let context={scope:'private-scope',platform:'web',path:origin.path,origin,routes,foreground:()=>foreground,
  navigate:href=>{actions.push(href);if(stuck)return;context={...context,path:unexpected?'/other':href.replace('/(tabs)','')};controller.configure(context);},
  startTrace:()=> 'trace',finishTrace:(id,drop)=>{assert.equal(id,'trace');traceFinished++;if(drop)discarded++;return drop?null:{events:[]};}};
 controller.configure(context);
 const done=()=>new Promise(resolve=>{if(!controller.snapshot().running)return resolve();const unsub=controller.subscribe(()=>{if(!controller.snapshot().running){unsub();resolve();}});});
 return {controller,actions,done,scopeChange:()=>controller.configure({...context,scope:'other-scope'}),background:()=>{foreground=false;},trace:()=>({traceFinished,discarded})};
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
 assert.match(dock,/registerNativeAutoTestDock\(chooseTab\)/);
 assert.match(dock,/persistentTabBarController\.press\(safeIndex\)/);
 assert.match(host,/dockPress\(dockOrder\.indexOf\(target\.id\)\)/);
 assert.match(host,/learningSessionEpoch/);
 assert.match(host,/AppState\.currentState==='active'/);
 assert.match(host,/path:'\/',href:'\/\(tabs\)'/);
 assert.match(host,/path:'\/developer-tools',href:'\/\(internal\)\/developer-tools'/);
});
