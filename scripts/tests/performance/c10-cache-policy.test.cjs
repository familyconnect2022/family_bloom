'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {isCacheFresh,isAuthorizationError,isServerConfirmed}=require('../../../src/services/performance/cachePolicy.cjs');
test('fresh cache is bounded, rejects future and invalid timestamps',()=>{
 assert.equal(isCacheFresh(100,100,10),true);
 assert.equal(isCacheFresh(100,109,10),true);
 assert.equal(isCacheFresh(100,110,10),false);
 assert.equal(isCacheFresh(100,99,10),false);
 for(const bad of [undefined,null,'100',NaN,Infinity])assert.equal(isCacheFresh(bad,105,10),false);
 assert.equal(isCacheFresh(100,NaN,10),false);
 assert.equal(isCacheFresh(100,105,0),false);
 assert.equal(isCacheFresh(100,105,Infinity),false);
});
test('authority errors are distinguished from transient transport failures',()=>{
 for(const code of ['permission-denied','firestore/permission-denied','unauthenticated','firestore/unauthenticated'])assert.equal(isAuthorizationError({code}),true);
 for(const code of ['unavailable','firestore/deadline-exceeded','aborted','not-found'])assert.equal(isAuthorizationError({code}),false);
 assert.equal(isAuthorizationError(null),false);
 assert.equal(isAuthorizationError(new Error('permission-denied')),false);
});
test('confirmed snapshot requires explicit server and no pending-write metadata',()=>{
 for(const metadata of [undefined,null,{}, {fromCache:false},{hasPendingWrites:false},{fromCache:true,hasPendingWrites:false},{fromCache:false,hasPendingWrites:true}])assert.equal(isServerConfirmed(metadata),false);
 assert.equal(isServerConfirmed({fromCache:false,hasPendingWrites:false}),true);
});

const {createRouteReadOwner}=require('../../../src/services/performance/routeReadOwner.cjs');

// C10 private-route owner: duplicate reads, replacement, late completion, remount.
test('route read owner blocks duplicate physical reads and releases on completion',()=>{
 const owner=createRouteReadOwner();assert.equal(owner.begin(),null);owner.open();
 const first=owner.begin();assert.ok(first);assert.equal(owner.begin(),null);
 assert.equal(first.isCurrent(),true);assert.equal(first.finish(),true);
 assert.equal(first.isCurrent(),false);assert.ok(owner.begin());
});
test('route read replacement rejects stale payload and stale finally',()=>{
 const owner=createRouteReadOwner();owner.open();
 const old=owner.begin(), current=owner.begin(true);
 assert.equal(old.isCurrent(),false);assert.equal(old.finish(),false);
 assert.equal(current.isCurrent(),true);assert.equal(owner.begin(),null);
 assert.equal(current.finish(),true);
});
test('private route scope close and strict effect re-open never revive old tickets',()=>{
 const owner=createRouteReadOwner();owner.open();const old=owner.begin();
 owner.close();assert.equal(owner.isActive(),false);assert.equal(owner.begin(),null);
 owner.open();const current=owner.begin();
 assert.equal(old.isCurrent(),false);assert.equal(old.finish(),false);
 assert.equal(current.isCurrent(),true);assert.equal(current.finish(),true);
});
test('route owners never coalesce or retain private payload across owners',()=>{
 const a=createRouteReadOwner(),b=createRouteReadOwner();a.open();b.open();
 const x=a.begin(),y=b.begin();a.close();
 assert.equal(x.isCurrent(),false);assert.equal(y.isCurrent(),true);
 y.finish();assert.ok(b.begin());
});

// C10 notification/fund read ownership: no duplicate overlapping fetch or stale result
// after route change; the ledger keeps confirmed server authority.
test('C10 old notification or ledger page cannot populate a replacement scope',async()=>{
 const owner=createRouteReadOwner();owner.open();const ticket=owner.begin();let resolve;
 const request=new Promise(r=>{resolve=r;});let painted=false;
 const read=request.then(()=>{if(ticket.isCurrent())painted=true;return ticket.finish();});
 assert.equal(owner.begin(),null);owner.close();owner.open();
 const fresh=owner.begin();resolve('private synthetic result');
 assert.equal(await read,false);assert.equal(painted,false);
 assert.equal(fresh.isCurrent(),true);fresh.finish();
});

test('notification and fund adapters fence scope and read the official ledger',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=p=>fs.readFileSync(path.resolve(__dirname,"../../..",p),'utf8');
 const notifications=source("src/app/(activity)/(notifications)/notifications.tsx"),fund=source("src/app/(home)/(fund)/home-fund.tsx"),service=source("src/services/home/homeFundService.ts");
 assert.match(notifications,/createRouteReadOwner/);
 assert.match(notifications,/ticket\.isCurrent\(\)/);
 assert.match(notifications,/key=\{JSON\.stringify/);
 assert.match(fund,/pageRevision\.current/);
 assert.match(fund,/ticket\.isCurrent\(\)/);
 assert.match(fund,/summaryReady/);
 assert.equal((service.match(/includeMetadataChanges: true/g)||[]).length,3);
 assert.equal((service.match(/isServerConfirmed\(snap\.metadata\)/g)||[]).length,3);
 assert.match(service,/runTransaction/);
 assert.equal((fund.match(/fetchMonthTotals\(activeFamilyId,monthKey\)/g)||[]).length,1);
 assert.doesNotMatch(fund,/refreshMonth\(/);
 assert.doesNotMatch(notifications,/notificationsMemoryCache/);
 assert.match(notifications,/pages\.every\(p=>p\.activityPage&&p\.reminderPage\)/);
});

// C10: run the same deterministic cases against each platform's actual catalog owner.
const catalog=require('../../../src/features/learning/articleCatalogSession.cjs');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const stats=revision=>({version:1,revision,counts:{all:1,science:0}});
const article={articleId:'article',articleRevision:1,coverMediaId:'cover'};
const oldImage={dataUrl:'data:image/png;base64,AAAA'};
const newImage={dataUrl:'data:image/png;base64,BBBB'};
test('C10 catalog retired watch and fallback cannot settle a replacement listener',async()=>{
 catalog.setArticleCatalogScope('u','family','watch');const f=catalog.getCatalogFeed('u','family','family');
 const old=deferred();let first,next,firstError,stops=0;
 catalog.startStats(f,()=>old.promise,(cb,fail)=>{first=cb;firstError=fail;cb(null);return()=>{stops++;fail();};});
 const pending=f.bootstrap;await Promise.resolve();
 catalog.retryStats(f,()=>Promise.reject(Error('unexpected fallback')),(cb)=>{next=cb;return()=>{};});
 assert.equal(stops,1);next(stats(2));first(stats(9));firstError();old.resolve({stats:stats(10)});await pending;
 assert.equal(f.stats.revision,2);assert.equal(f.statsError,false);
 catalog.setArticleCatalogScope(null,null);
});
test('C10 catalog explicit invalidation fences old cover and keeps replacement flight',async()=>{
 catalog.setArticleCatalogScope('u','family','cover');const f=catalog.getCatalogFeed('u','family','family');
 const old=deferred(),fresh=deferred();let calls=0;
 const p=catalog.loadCatalogCover(f,article,()=>{calls++;return old.promise;});const rejected=assert.rejects(p,/CATALOG_SCOPE_CHANGED/);await Promise.resolve();
 catalog.invalidateArticleCatalog();const q=catalog.loadCatalogCover(f,article,()=>{calls++;return fresh.promise;});await Promise.resolve();
 old.resolve(oldImage);await rejected;
 assert.equal(catalog.peekCatalogCover(f,article),undefined);
 const same=catalog.loadCatalogCover(f,article,()=>{throw Error('duplicate read');});fresh.resolve(newImage);
 assert.equal(await q,newImage.dataUrl);assert.equal(await same,newImage.dataUrl);assert.equal(calls,2);assert.equal(catalog.peekCatalogCover(f,article),newImage.dataUrl);
 catalog.setArticleCatalogScope(null,null);
});
test('C10 catalog failed-image retry retires old request; stats change fences only its feed',async()=>{
 catalog.setArticleCatalogScope('u','family','retry');const f=catalog.getCatalogFeed('u','family','family'),g=catalog.getCatalogFeed('u','family','community');
 let notify;catalog.startStats(f,async()=>{throw Error('unexpected stats read')},cb=>{notify=cb;return()=>{}});notify(stats(1));
 const old=deferred(),other=deferred(),fresh=deferred();
 const p=catalog.loadCatalogCover(f,article,()=>old.promise);const pRejected=assert.rejects(p,/CATALOG_SCOPE_CHANGED/);
 const q=catalog.loadCatalogCover(g,article,()=>other.promise);await Promise.resolve();
 catalog.forgetCatalogCover(f,article);const r=catalog.loadCatalogCover(f,article,()=>fresh.promise);const rRejected=assert.rejects(r,/CATALOG_SCOPE_CHANGED/);await Promise.resolve();
 notify(stats(2));old.resolve(oldImage);fresh.resolve(newImage);other.resolve(newImage);
 await pRejected;await rRejected;assert.equal(await q,newImage.dataUrl);
 assert.equal(catalog.peekCatalogCover(f,article),undefined);assert.equal(catalog.peekCatalogCover(g,article),newImage.dataUrl);
 catalog.setArticleCatalogScope(null,null);
});
test('C10 catalog force-refresh prevents old pagination from appending to the replacement head',async()=>{
 catalog.setArticleCatalogScope('u','family','page');const f=catalog.getCatalogFeed('u','family','family');
 const initial={articles:[{articleId:'old'}],cursor:'next'};const replacement={articles:[{articleId:'new'}],cursor:'next'};
 await catalog.loadCatalogPage(f,'all','',async()=>initial,()=>true);
 const old=deferred(),head=deferred();
 const p=catalog.loadCatalogPage(f,'all','',()=>old.promise,()=>true,'next');const rejected=assert.rejects(p,/CATALOG_SCOPE_CHANGED/);await Promise.resolve();
 const q=catalog.loadCatalogPage(f,'all','',()=>head.promise,()=>true,null,true);
 const same=catalog.loadCatalogPage(f,'all','',()=>{throw Error('duplicate page')},()=>true,'next');await Promise.resolve();
 head.resolve(replacement);assert.deepEqual((await q).rows,replacement.articles);assert.deepEqual((await same).rows,replacement.articles);
 old.resolve({articles:[{articleId:'retired'}],cursor:null});await rejected;
 assert.deepEqual(catalog.cachedPage(f,'all','').rows,replacement.articles);
 catalog.setArticleCatalogScope(null,null);
});
test('C10 catalog family-only read bypasses a previously cached stats shortcut',async()=>{
 catalog.setArticleCatalogScope('u','family','lite');const f=catalog.getCatalogFeed('u','family','family');
 catalog.startStats(f,async()=>{throw Error('unexpected read')},cb=>{cb(stats(1));return()=>{}});
 let calls=0;const request=async()=>{calls++;return {articles:[{articleId:'actual'}],cursor:null};};
 assert.deepEqual((await catalog.loadCatalogPage(f,'science','',request,()=>true)).rows,[]);assert.equal(calls,0);
 assert.equal(catalog.cachedPage(f,'science','',true),null);
 assert.equal((await catalog.loadCatalogPage(f,'science','',request,()=>true,null,false,true)).rows[0].articleId,'actual');assert.equal(calls,1);
 catalog.setArticleCatalogScope(null,null);
});

// Load the actual native repository with synthetic SDK transport, not a native device.
test('C10 native sharing abandons timed-out cursor and fences scope/namespace',async()=>{
 const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
 const input=fs.readFileSync(path.resolve(__dirname,'../../../src/features/study/nativeSharingRepository.ts'),'utf8');
 const compiled=ts.transpileModule(input,{fileName:'nativeSharingRepository.ts',compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},reportDiagnostics:true});
 assert.equal(compiled.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
 const uid='synthetic-user',fid='synthetic-family';let active=true;const jobs=[],ref=(base,...parts)=>({path:[base.path??'',...parts].filter(Boolean).join('/')});
 const firestore={getFirestore:()=>({}),collection:ref,doc:ref,orderBy:(...args)=>args,limit:n=>n,startAfter:d=>({after:d.origin}),query:(r,...args)=>({r,args}),getDocs:q=>{const job=deferred();jobs.push({q,...job});return job.promise;}};
 const api={exports:{}},mocks={'@react-native-firebase/firestore':firestore,'@react-native-firebase/auth':{getAuth:()=>({currentUser:{uid}})},'../learning/familyDocument/formDocument.cjs':{readFieldDocument:()=>true},'../learning/familyDocument/draftRequest':{nativeDraftRequest:async()=>({})}};
 new Function('require','module','exports',compiled.outputText)(name=>{assert.ok(Object.hasOwn(mocks,name),name);return mocks[name]},api,api.exports);
 const repo=api.exports.createNativeSharingRepository({uid,familyId:fid,name:()=>uid,authorize:async()=>{},active:()=>active});
 const page=(qid,cursor,controller=new AbortController())=>repo({action:'nativeSharingPage',qid,cursor},controller.signal);
 const snapshot=(id,origin)=>({docs:[{id,origin,data:()=>({title:id})}],size:1});
 const controller=new AbortController(),late=page(null,null,controller),reject=assert.rejects(late,/REQUEST_TIMEOUT/);assert.equal(jobs.length,1);
 controller.abort();jobs[0].resolve(snapshot('abandoned','old'));await reject;
 await assert.rejects(page(null,'abandoned'),/INVALID_CURSOR/);assert.equal(jobs.length,1);
 const q=page(null,null);jobs[1].resolve(snapshot('same','question'));await q;
 const a=page('questions',null);jobs[2].resolve(snapshot('same','answer'));await a;
 const more=page(null,'same');assert.equal(jobs[3].q.args.find(v=>v.after).after,'question');
 active=false;const invalid=assert.rejects(more,/AUTH_CHANGED/);jobs[3].resolve(snapshot('late','old'));await invalid;
});

// In-app suite uses isolated synthetic modules; never report a live or disk benchmark.
test('C10 shared auto-test stage records synthetic assertions and explicit unmeasured runtime coverage',async()=>{
 const {runC10SyntheticAudit}=require('../../../src/services/performance/c10SyntheticAudit.cjs');let tick=0;
 const result=await runC10SyntheticAudit({guard:()=>true,clock:()=>++tick});
 assert.equal(result.mode,'synthetic-core-only');assert.equal(result.cases.length,4);assert.ok(result.cases.every(c=>c.status==='PASS'));
 assert.equal(result.cases.find(c=>c.id==='C10-OUTBOX-SIM').metrics.oneSyntheticRemoteIdentity,true);
 assert.ok(result.unmeasured.includes('physical Firebase requests/listeners and billed reads'));
 assert.ok(result.unmeasured.includes('persistent storage after process death'));
 await assert.rejects(runC10SyntheticAudit({guard:()=>false}),/SCOPE_CHANGED/);
});
