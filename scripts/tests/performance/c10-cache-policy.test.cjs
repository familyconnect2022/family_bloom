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
 assert.match(notifications,/useFocusEffect\(useCallback\(\(\) => \{\s*readOwner.open\(\)/);
 assert.match(notifications,/if\(!readOwner.isActive\(\)\)return;/);
 assert.match(notifications,/return\(\)=>readOwner.close\(\);\s*}, \[load,readOwner\]/);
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

// Exercise the actual catalogue component with synthetic React and request boundaries.
test('C10 draft catalogue prevents double fetch and ignores completion after scope retirement',async()=>{
 const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
 const source=fs.readFileSync(path.resolve(__dirname,'../../../src/features/learning/familyDocument/DraftCatalogue.tsx'),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true},reportDiagnostics:true});
 assert.equal(compiled.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
 let cleanup,updates=0,requests=0;
 const react={useState(v){return [v,()=>updates++];},useMemo(fn){return fn();},useLayoutEffect(fn){cleanup=fn();},createElement(type,props,...children){return {type,props:props||{},children};}};
 const job=deferred(),api={exports:{}};
 new Function('require','module','exports',compiled.outputText)(name=>{
  if(name==='react')return react;
  if(name==='react-native')return {Pressable:'Pressable',View:'View',TextInput:'TextInput'};
  if(name.endsWith('BloomText'))return {BloomText:'Text'};
  if(name.endsWith('routeReadOwner.cjs'))return {createRouteReadOwner};
  if(name.endsWith('bundle-provenance.json'))return {learningSelectionProtocol:1};
  if(name==='./draftCatalogue.cjs')return {mergeRows:(...rows)=>rows.flat(),readPage:async()=>{requests++;return job.promise;}};
  throw Error(name);
 },api,api.exports);
 const root=api.exports.DraftCatalogue({uid:'synthetic',familyId:'family',request:async()=>{},learning:false,moment:true,colors:{},onOpen:()=>{}});
 const press=root.children.find(c=>c?.type==='Pressable');assert.ok(press);
 press.props.onPress();press.props.onPress();assert.equal(requests,1);
 cleanup();const before=updates;job.resolve({cursor:null,rows:[]});await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(updates,before);press.props.onPress();assert.equal(requests,1);
});

// No live Firebase writes: exercise the real memory-book adapter with a mock transport.
test('C10 memory book retains the reserved identity after ambiguous save and rejects retired scope',async()=>{
 const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
 const source=fs.readFileSync(path.resolve(__dirname,'../../../src/services/memory/memoryBookService.ts'),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 assert.equal(compiled.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
 let reservations=0,reads=0,writes=0,loseAck=true,active=true,wait=null;const data=new Map(),auth={currentUser:{uid:'synthetic'}};
 const firestore={getFirestore:()=>({}),collection:(_db,p)=>({path:p}),doc:(db,p)=>p?{id:p.split('/').pop(),path:p}:{id:'reserved-'+(++reservations),path:db.path+'/reserved-'+reservations},getDoc:async ref=>{reads++;if(wait)await wait.promise;return {exists:()=>data.has(ref.path),data:()=>data.get(ref.path)};},setDoc:async(ref,body)=>{writes++;data.set(ref.path,body);if(loseAck){loseAck=false;throw Error('ACK_LOST');}}};
 const api={exports:{}};
 new Function('require','module','exports',compiled.outputText)(name=>{
  if(name==='@react-native-firebase/firestore')return firestore;
  if(name==='@react-native-firebase/auth')return {getAuth:()=>auth};
  if(name.endsWith('firestorePaths'))return {FIRESTORE_PATHS:{memoryBook:(f,id)=>f+'/books/'+id,memoryBooks:f=>f+'/books'}};
  if(name.endsWith('momentsService'))return {momentsService:{listFamilyTimelineOnce:()=>{throw Error('unexpected family fallback');}}};
  throw Error(name);
 },api,api.exports);
 const service=api.exports.memoryBookService,id=service.reserveId('family');
 const input={id,familyId:'family',scope:'family',personId:null,title:'First',subtitle:'',coverMomentId:'a',momentIds:['a']};
 await assert.rejects(service.save(input,()=>active),/ACK_LOST/);
 const saved=await service.save({...input,title:'Second'},()=>active);
 assert.equal(saved.id,id);assert.equal(data.size,1);assert.equal(writes,2);assert.equal(reservations,1);assert.equal(data.get('family/books/'+id).title,'Second');
 await assert.rejects(service.loadSourceMoments('family','person',null),/PERSON_REQUIRED/);
 wait=deferred();const pending=service.save(input,()=>active);const rejected=assert.rejects(pending,/AUTH_CHANGED/);active=false;wait.resolve();await rejected;
 assert.equal(writes,2);assert.equal(reads,3);
});

// Real invitation adapters, synthetic transport. Never create a live invite or match.
test('C10 board listeners await server ACK, release both directions and fence late callbacks',()=>{
 const ts=require('typescript'),fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.resolve(__dirname,'../../../src/services/games/firebaseBoardInvitations.ts'),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 assert.equal(compiled.diagnostics.length,0);
 const jobs=[],api={exports:{}},events=[],errors=[];
 const sdk={getFirestore:()=>({}),collection:(_db,path)=>path,where:field=>field,query:(p,f)=>({p,f}),
  onSnapshot:(query,...args)=>{const [options,data,fail]=args.length===3?args:[null,...args];const job={query,options,data,fail,stops:0};jobs.push(job);return ()=>{job.stops++;};}};
 new Function('require','module','exports',compiled.outputText)(name=>{
  if(name.endsWith('/firestore'))return sdk;
  if(name==='../lib/firebase')return {webFirebase:()=>({db:{}})};
  if(name.endsWith('listenerDelivery.cjs'))return require('../../../src/services/performance/listenerDelivery.cjs');
  throw Error(name);
 },api,api.exports);
 const {watchMyFirebaseInvitations,watchInvitationSlots}=api.exports;
 const close=watchMyFirebaseInvitations('f','u',rows=>events.push(rows),e=>errors.push(e));
 assert.equal(jobs.length,2);assert.ok(jobs.every(j=>j.options.includeMetadataChanges));
 const snapshot=(fromCache,hasPendingWrites,familyId='f')=>({metadata:{fromCache,hasPendingWrites},docs:[{id:'i',metadata:{hasPendingWrites},data:()=>({familyId,fromUid:'u',toUid:'v',inviteId:'i',status:'ACCEPTED'})}]});
 jobs[0].data(snapshot(true,false));jobs[0].data(snapshot(false,true));assert.equal(events.length,0);
 jobs[0].data(snapshot(false,false));assert.equal(events[0][0].inviteId,'i');
 jobs[1].data(snapshot(false,false,'other'));assert.equal(events[1].length,1);
 jobs[1].fail(Error('revoked'));assert.deepEqual(events.at(-1),[]);assert.equal(errors.length,1);
 close();close();jobs[0].data(snapshot(false,false));jobs[0].fail(Error('late'));
 assert.equal(events.length,3);assert.equal(errors.length,1);assert.deepEqual(jobs.map(j=>j.stops),[1,1]);
 const slots=[];const release=watchInvitationSlots('f',rows=>slots.push(rows),e=>errors.push(e));
 jobs[2].data({docs:[{id:'u',data:()=>({status:'PENDING',holdUntilMs:Date.now()+30000})}]});
 assert.ok(slots[0].u);release();release();jobs[2].data({docs:[]});jobs[2].fail(Error('late'));
 assert.equal(jobs[2].stops,1);assert.equal(slots.length,1);assert.equal(errors.length,1);
});

test('C10 Moment deep links join within scope, exclude hidden posts and retire replaced requests',async()=>{
 const ts=require('typescript'),fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.resolve(__dirname,'../../../src/services/moments/momentDeepLinkCache.ts'),'utf8');
 const api={exports:{}};
 new Function('module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(api,api.exports);
 const cache=api.exports.momentDeepLinkCache,old=deferred(),fresh=deferred();let calls=0;
 const row={familyId:'f',id:'m',moderationStatus:'visible'};
 cache.setScope('f','u1');const a=cache.prefetch('f','m',()=>{calls++;return old.promise;});
 assert.equal(cache.prefetch('f','m',assert.fail),a);await Promise.resolve();assert.equal(calls,1);
 cache.setScope('f','u2');const b=cache.prefetch('f','m',()=>fresh.promise);await Promise.resolve();
 old.resolve(row);assert.equal(await a,null);assert.equal(cache.getPending('f','m'),b);
 fresh.resolve(row);assert.equal(await b,row);assert.equal(cache.get('f','m'),row);
 cache.clear('f','m');assert.equal(await cache.prefetch('f','m',async()=>({...row,moderationStatus:'hidden'})),null);
 assert.equal(await cache.prefetch('f','m',async()=>({...row,familyId:'elsewhere'})),null);
 const late=deferred();const pending=cache.prefetch('f','m',()=>late.promise);await Promise.resolve();
 cache.clear('f','m');cache.put('f',row);late.reject(Error('stale'));assert.equal(await pending,null);assert.equal(cache.get('f','m'),row);
 cache.setScope(null,null);assert.equal(cache.get('f','m'),null);assert.equal(await cache.prefetch('f','m',assert.fail),null);
});

test('C10 native feed keeps live pages after late hydration and ignores pagination after blur or a role change',async()=>{
 const ts=require('typescript'),fs=require('node:fs'),path=require('node:path');
 const src=fs.readFileSync(path.resolve(__dirname,'../../../src/hooks/moments/useFamilyMoments.ts'),'utf8');
 const api={exports:{}},slots=[],jobs=[],subscriptions=[];
 let index=0,scope='user-family-member',shared=null,live,stop;
 const depsChanged=(a,b)=>!a||a.length!==b.length||a.some((v,i)=>!Object.is(v,b[i]));
 function memo(fn,deps){const i=index++;if(depsChanged(slots[i]?.deps,deps))slots[i]={deps,value:fn()};return slots[i].value;}
 function effect(fn,deps){const i=index++;if(depsChanged(slots[i]?.deps,deps)){slots[i]?.cleanup?.();slots[i]={deps,cleanup:fn()};}}
 const hooks={useRef:v=>memo(()=>({current:v}),[]),useState:v=>{const i=index++;slots[i]??={v};return [slots[i].v,x=>{slots[i].v=typeof x==='function'?x(slots[i].v):x;}];},useMemo:memo,useCallback:(fn,deps)=>memo(()=>fn,deps),useLayoutEffect:effect,useEffect:effect};
 const service={subscribeLatest:(family,cb)=>{const s={family,cb,closed:false};subscriptions.push(s);return ()=>{s.closed=true;};},listMore:(_family,cursor)=>{const job=deferred();jobs.push({...job,cursor});return job.promise;}};
 const mocks={react:hooks,'../../context/AuthContext':{useAuth:()=>({user:{uid:'u'}})},'../../context/FamilyRealtimeContext':{useFamilyMomentsRealtime:()=>shared,useVerifiedFamilyQueryScope:()=>scope},
 '../../context/TabRuntimeContext':{useTabLiveEffect:(_tab,fn,deps)=>effect(()=>{live=()=>fn({isCurrent:()=>true});stop=live();return ()=>stop?.();},deps)},
 '../../services/bootstrap/familyHomeWarmCache':{familyHomeWarmCache:{update:()=>{}}},'../../services/moments/momentsService':{momentsService:service},'../../services/moments/momentEntityCache':loadMomentEntityCache()};
 new Function('require','module','exports',ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>{assert.ok(mocks[n],n);return mocks[n];},api,api.exports);
 const render=()=>{index=0;return api.exports.useFamilyMoments('f');};
 const page=id=>({items:[{id,createdAt:id,familyId:'f'}],cursor:id,hasMore:true});
 render();subscriptions[0].cb(page('head'));const view=render();const first=view.loadMore();await view.loadMore();assert.equal(jobs.length,1);
 jobs[0].resolve(page('tail'));await first;shared={familyId:'f',page:page('disk')};render();
 assert.deepEqual(render().moments.map(x=>x.id).sort(),['head','tail']);assert.equal(subscriptions.length,1);
 const pending=render().loadMore();assert.equal(jobs[1].cursor,'tail');stop();jobs[1].resolve(page('retired'));await pending;
 stop=live();subscriptions.at(-1).cb(page('head'));assert.deepEqual(render().moments.map(x=>x.id).sort(),['head','tail']);
 const old=subscriptions.at(-1);scope='user-family-admin';shared=null;assert.deepEqual(render().moments,[]);old.cb(page('late'));assert.deepEqual(render().moments,[]);
 subscriptions.at(-1).cb(page('new'));assert.deepEqual(render().moments.map(x=>x.id),['new']);
});

function loadMomentEntityCache(){
 const ts=require('typescript'),fs=require('node:fs'),path=require('node:path');
 const src=fs.readFileSync(path.resolve(__dirname,'../../../src/services/moments/momentEntityCache.ts'),'utf8');
 const api={exports:{}};
 new Function('module','exports',ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(api,api.exports);
 return api.exports;
}
test('C10 Moment identity requires matching content and never crosses the verified feed boundary',()=>{
 const {createMomentEntityCache}=loadMomentEntityCache();
 const read=createMomentEntityCache('f'),another=createMomentEntityCache('f');
 const item={familyId:'f',id:'a',updatedAt:'same',caption:'caption',media:[{id:'one',secureUrl:'old'}],personIds:['p'],reactionCounts:{like:2},commentCount:0,moderationStatus:'visible'};
 assert.equal(read([item])[0],item);assert.equal(read([structuredClone(item)])[0],item);
 assert.notEqual(another([structuredClone(item)])[0],item);
 for(const change of [{media:[{id:'one',secureUrl:'new'}]},{personIds:[]},{commentCount:1},{reactionCounts:{like:3}},{richBody:'changed'}]){
  const updated={...item,...change};assert.equal(read([updated])[0],updated);assert.equal(read([item])[0],item);
 }
 assert.deepEqual(read([{...item,familyId:'other'},{...item,moderationStatus:'hidden'}]),[]);
 assert.notEqual(read([structuredClone(item)])[0],item);assert.deepEqual(createMomentEntityCache(null)([item]),[]);
});

test('C10 native notifications and Moment deep links use the same verified server-read owner',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=p=>fs.readFileSync(path.resolve(__dirname,'../../..',p),'utf8');
 const moments=source('src/app/(tabs)/moments.tsx'),notifications=source('src/app/(activity)/(notifications)/notifications.tsx'),push=source('src/components/system/BloomPushBridge.tsx'),service=source('src/services/moments/momentsService.ts');
 assert.match(moments,/momentDeepLinkCache.getPending\(activeFamilyId,highlightMomentId\)[\s\S]*?getByIdFromServer\(activeFamilyId, highlightMomentId\)/);
 assert.match(notifications,/activity.familyId === activeFamilyId && activity.sourceType === "moment"/);
 assert.match(notifications,/getByIdFromServer\(activity.familyId, activity.sourceId!\)/);
 assert.match(push,/data.familyId === activeFamilyId && data.sourceType === "moment"/);
 assert.match(push,/getByIdFromServer\(data.familyId!, data.sourceId!\)/);
 assert.match(service,/getDocFromServer\(doc\(getFirestore\(\),FIRESTORE_PATHS.moment\(familyId,postId\)\)\);\s*if\(!isServerConfirmed\(snapshot.metadata\)\)throw/);
});

test('C10 native Moment server read cannot confirm a pending write or cache-only absence',async()=>{
 const ts=require('typescript'),fs=require('node:fs'),path=require('node:path'),policy=require('../../../src/services/performance/cachePolicy.cjs'),api={exports:{}};
 const source=fs.readFileSync(path.resolve(__dirname,'../../../src/services/moments/momentsService.ts'),'utf8');
 let metadata,reads=0;
 const snapshot={exists:()=>false,get metadata(){return metadata;}};
 const modules={'@react-native-firebase/firestore':{doc:()=>({}),getFirestore:()=>({}),getDocFromServer:async()=>{reads++;return snapshot;}},'../firebase/firestorePaths':{FIRESTORE_PATHS:{moment:(f,m)=>f+'/'+m}},'../performance/cachePolicy.cjs':policy};
 new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>modules[name]??{},api,api.exports);
 for(const m of [{fromCache:true,hasPendingWrites:false},{fromCache:false,hasPendingWrites:true},undefined]){
  metadata=m;await assert.rejects(api.exports.momentsService.getByIdFromServer('f','m'),/MOMENT_SERVER_UNCONFIRMED/);
 }
 metadata={fromCache:false,hasPendingWrites:false};assert.equal(await api.exports.momentsService.getByIdFromServer('f','m'),null);assert.equal(reads,4);
});

test('native offline pilot exercises retry and precise rollback without live writes',async()=>{
 const {runOfflinePilot}=require('../../../src/services/performance/offlinePilot.cjs');
 const result=await runOfflinePilot(()=>true);
 assert.equal(result.cases[0].status,'PASS');
 await assert.rejects(runOfflinePilot(()=>false),/SCOPE_CHANGED/);
});
test('display projections share pending reads and cannot repopulate after invalidation',async()=>{
 const fs=require('node:fs'),ts=require('typescript'),api={};
 const source=fs.readFileSync(require.resolve('../../../src/services/performance/displayRead.ts'),'utf8');
 new Function('exports','require',ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}))(api,()=>({isCacheFresh}));
 const cache=api.displayRead(60000);
 let finish;
 const load=()=>new Promise(resolve=>{finish=resolve;});
 const old=cache.read('a',load);
 assert.equal(old,cache.read('a',load));
 const epoch=cache.epoch();
 cache.clear();
 await cache.read('a',async()=>2);
 finish(1);await old;cache.put('a',3,epoch);
 assert.equal(await cache.read('a',async()=>4),2);
 const late=cache.read('a',load,true);
 await cache.read('a',async()=>5,true);
 finish(6);await late;
 assert.equal(await cache.read('a',async()=>7),5);
 cache.clear('a');
 await assert.rejects(cache.read('a',async()=>{throw Error('offline');}));
 assert.equal(await cache.read('a',async()=>8),8);
});
test('native frame samples ignore stale focus and stale renders',()=>{
 const r=require('../../../src/services/performance/tabReadiness.cjs').createTabReadiness();
 const a=r.commit('1','home','loading',false),b=r.commit('1','home','ready',true);
 r.frame('1','home',a);r.clear('1','home',a);
 assert.equal(r.read('1','home').frameOpportunity,false);
 r.frame('1','home',b);assert.equal(r.read('1','home').frameOpportunity,true);
 assert.equal(r.read('2','home'),null);
});

test('priority display queue joins only live identical reads and fences scope reset',async()=>{
 const {createDisplayQueue}=require('../../../src/services/performance/displayQueue.cjs');
 const q=createDisplayQueue(()=>1);
 const log=[];let resolve;
 const active=q.read(['a'],()=>new Promise(done=>{resolve=done;}));
 assert.equal(active,q.read(['a'],async()=>0));
 const low=q.read(['b'],async()=>log.push('b'),3);
 const high=q.read(['c'],async()=>log.push('c'),0);
 await Promise.resolve();resolve(1);await Promise.all([active,low,high]);
 assert.deepEqual(log,['c','b']);
 const stale=q.read(['same'],()=>new Promise(done=>{resolve=done;}));
 await Promise.resolve();
 const waiting=q.read(['queued'],async()=>log.push('stale'));
 q.reset();resolve(1);
 await Promise.all([stale,waiting].map(task=>assert.rejects(task,/SCOPE_CHANGED/)));
 assert.equal(await q.read(['same'],async()=>2),2);
 assert.deepEqual(log,['c','b']);
});
test('duplicate offline sends share a dispatch and reject conflicting payloads',async()=>{
 const {dispatchCommentIntent}=require('../../../src/services/performance/commentOutbox.cjs');
 const item={id:'same-comment-01',text:'sample',createdAt:3};let sent=0,removed=0;
 const box={stage:async()=>{},settle:async()=>{removed++;}};
 const run=row=>dispatchCommentIntent(box,row,async()=>{sent++;},()=>true);
 const a=run(item),b=run({...item});
 await assert.rejects(run({...item,text:'other'}),/OUTBOX_ID_CONFLICT/);
 assert.equal((await a).status,'acked');assert.equal((await b).status,'acked');
 assert.equal(sent,1);assert.equal(removed,1);
});

for(const kind of ['chess','xiangqi'])test(kind+' cancels late tokens and detaches socket reconnects',async()=>{
 const fs=require('node:fs'),ts=require('typescript'),api={},Emitter=require('node:events');
 const path=require('node:path').resolve(__dirname,'../../../src/services',kind,kind+'SocketService.ts');
 const js=ts.transpile(fs.readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020});
 let finish,socket,count=0;
 const auth={currentUser:{uid:'a',getIdToken:()=>new Promise(done=>{finish=done;})}};
 const events=new Proxy({},{get:(_,key)=>key});
 const io=()=>{
  count++;socket=new Emitter();socket.io=new Emitter();socket.onAny=()=>{};socket.offAny=()=>{};
  socket.connect=()=>{socket.connected=true;};socket.disconnect=()=>{socket.connected=false;};
  return socket;
 };
 new Function('exports','require',js)(api,()=>({getAuth:()=>auth,io,CHESS_EVENTS:events,XIANGQI_EVENTS:events,ENV:{chessSocketUrl:'https://fixture.invalid'}}));
 const service=api[kind+'SocketService'];
 const late=service.connect();service.disconnect();finish('late');
 await assert.rejects(late,/SCOPE_CHANGED/);assert.equal(count,0);
 const a=service.connect(),b=service.connect();finish('current');await Promise.all([a,b]);
 assert.equal(count,1);const first=socket;first.io.emit('reconnect_attempt');
 service.disconnect();finish('old');await Promise.resolve();
 assert.equal(first.io.listenerCount('reconnect_attempt'),0);assert.equal(first.auth,undefined);
});
test('binary media coalesces simultaneous token acquisition only',async()=>{
 const fs=require('node:fs'),ts=require('typescript'),api={};
 const src=fs.readFileSync(require.resolve('../../../src/features/learning/familyDocument/draftRequest.ts'),'utf8');
 const js=ts.transpile(src,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020});
 let calls=0;
 const user={uid:'u',getIdToken:async()=>{calls++;return 'fixture';}};
 new Function('exports','require',js)(api,()=>({getAuth:()=>({currentUser:user}),ENV:{momentMediaApiUrl:'https://fixture.invalid'}}));
 const run=()=>api.nativeDraftRequest('u','f',{action:'readArticleMedia',_clientArticleBinary:true},{aborted:true});
 await Promise.all([run(),run(),run()].map(p=>assert.rejects(p,/DRAFT_REQUEST_ABORTED/)));
 assert.equal(calls,1);await assert.rejects(run(),/DRAFT_REQUEST_ABORTED/);assert.equal(calls,2);
});

test('new scope can read while previous transport is stalled',async()=>{
 const q=require('../../../src/services/performance/displayQueue.cjs').createDisplayQueue(()=>1);
 const old=q.read(['same'],()=>new Promise(()=>{}));
 await Promise.resolve();
 q.reset();
 await assert.rejects(old,/DISPLAY_SCOPE_CHANGED/);
 let ran=false;
 const fresh=q.read(['same'],()=>{ran=true;return 123;});
 await Promise.resolve();
 assert.equal(ran,true);
 assert.equal(await fresh,123);
});

test('C17 path timing excludes live delay, unobserved paths and non-tab routes',()=>{
 const {auditParity}=require('../../../src/services/performance/auditParity.cjs');
 const steps=Array.from({length:25},(_,i)=>({tab:'home',status:'MEASURED',durationMs:500,routeAckMs:i+1}));
 steps.push({tab:'garden',status:'MEASURED',routeAckMs:9000,readiness:{state:'static',focusEffectMs:1}});
 const m=auditParity(steps);
 assert.deepEqual([m.routeLatency.samples,m.routeLatency.p50Ms,m.routeLatency.p95Ms],[25,13,24]);
 assert.equal(m.readiness.static,1);
 assert.equal(m.extraRoutes[0].status,'UNMEASURED');
 delete steps[0].routeAckMs;
 assert.equal(auditParity(steps).routeLatency.excluded,1);
});
test('C17 extended native audit separates path and live, samples three more screens and returns',async()=>{
 const {createAutoTestController,auditRoutes}=require('../../../src/services/performance/autoTestController.cjs');
 const {tabReadiness}=require('../../../src/services/performance/tabReadiness.cjs');
 let now=0;
 const c=createAutoTestController({clock:()=>now,sleep:async n=>{now+=n;}});
 const origin={id:'inspector',href:'/origin',path:'/origin'};
 const routes=['moments','planner','family','play','home'].map(id=>({id,path:'/'+id,href:'/'+id}));
 const ctx={extended:true,platform:'android',scope:'private-scope',readListenerSnapshot:()=>({active:1,subscribers:1,idle:0,ownership:[{kind:'family.graph.snapshot',running:ctx.path==='/family'}]}),origin,routes,path:origin.path,foreground:()=>true,
  startTrace:()=>'trace',finishTrace:()=>null,navigate:async(href,guard,pathSeen)=>{
   const t=[origin,...routes,...auditRoutes].find(x=>x.href===href);
   now+=80;ctx.path=t.path;pathSeen();now+=180;
   const id=c.sampleId(),token=tabReadiness.commit(id,t.id,'ready',true);
   if(token)tabReadiness.frame(id,t.id,token);
  }};
 c.configure(ctx);
 const done=new Promise(resolve=>c.subscribe(()=>{if(!c.snapshot().running)resolve();}));
 assert(c.start({benchmarkStages:[{}]}));await done;
 const r=c.snapshot().report;
 assert.equal(r.navigation.returned,true);assert.equal(r.navigation.steps.length,28);
 const visits=r.navigation.steps.filter(s=>s.registryAtFamilyVisit);
 assert.equal(visits.length,5);
 for(const {registryAtFamilyVisit:v} of visits)assert.deepEqual([v.before.graphRunning,v.onFamily.graphRunning,v.nextRoute.graphRunning],[0,1,0]);
 assert.equal(r.navigation.tabLatency.samples,25);assert.equal(r.navigation.tabLatency.p50Ms,260);
 assert.equal(r.auditParity.routeLatency.p50Ms,80);assert.equal(r.readinessSummary.ready,28);
 assert(!JSON.stringify(r).includes(ctx.scope));
});
test('C17 warm binary hits share conversion within a flight and respect close',async()=>{
 const {createArticleReaderCache}=require('../../../src/features/learning/articleReaderCache.cjs');
 const id='a'.repeat(64),warm={valid:()=>true,getBinary:()=>({format:'png',data:Uint8Array.of(1)})};
 const load=createArticleReaderCache(()=>assert.fail(),id,1,{warm});
 const a=load(id);assert.equal(a,load(id));await a;
 assert.equal(load.conversionStats().calls,1);
 const pending=load(id);load.close();await assert.rejects(pending,/READER_SCOPE_CHANGED/);
});

test('C17 native UI driver waits for decoded pictures, scrolls, closes and reopens privately',async()=>{
 const {registerGarden,runNativeReader}=require('../../../src/services/performance/nativeReaderAudit.cjs');
 let t=0,opens=0,closes=0;const fixture={articleId:'private',articleRevision:7};
 const off=registerGarden('s',{
  open:async(f,p,valid)=>{assert(valid());assert.equal(f,fixture);opens++;p.height=100;p.content=210;p.pictures=1;p.scroll=y=>{if(y===110)p.decoded.add({});};},
  close:p=>{p.scroll=null;closes++;}
 });
 const options={clock:()=>t,sleep:async ms=>{t+=ms;}};
 assert.equal((await runNativeReader('wrong',fixture,()=>true,options)).status,'BLOCKED');
 const r=await runNativeReader('s',fixture,()=>true,options);
 assert.deepEqual([r.status,opens,closes],['MEASURED',2,2]);assert(!JSON.stringify(r).includes('private'));
 off();
});
test('C17 UI timeout invalidates late responses and never starts second pass',async()=>{
 const {registerGarden,runNativeReader}=require('../../../src/services/performance/nativeReaderAudit.cjs');
 let t=0,valid,closed=0;
 const off=registerGarden('s',{open:(_,p,guard)=>{valid=guard;return new Promise(()=>{});},close:()=>closed++});
 const r=await runNativeReader('s',{},()=>true,{clock:()=>t,sleep:async ms=>{t+=ms;},timeout:400});
 assert.deepEqual([valid(),closed,r.status,r.reason],[false,1,'PARTIAL','READER_AUDIT_TIMEOUT']);off();
});

require('./c19.test.cjs');

// CP13: execute exact Home live-effect body with isolated auth and registry adapters.
test('CP13 Home gates all three heads on verified scope and ignores retired callbacks',()=>{
 const fs=require('node:fs'),ts=require('typescript');
 const src=fs.readFileSync(require.resolve('../../../src/hooks/family/useFamilyDashboard.ts'),'utf8');
 const body=src.slice(src.indexOf('  useTabLiveEffect("home", (scope) => {'),src.indexOf('  const upcomingEvents = useMemo('));
 assert.ok(body.includes('return () => stops.forEach'));
 function install(yearlyScope,ref,live=true){
  const registered=[],updates=[],stops=[];
  const noop=()=>{},track=(...v)=>updates.push(v);
  const register=o=>{registered.push(o);return()=>stops.push(o.listenerName)};
  const args={useTabLiveEffect:(_tab,effect)=>{args.dispose=effect({isCurrent:()=>live});},familyId:'f',user:{uid:'u'},yearlyScope,yearlyScopeRef:ref,
   subscribeSharedRealtime:register,subscribeSharedYearlyEvents:(_f,_scope,key,name,options)=>register({key,listenerName:name,...options}),
   DATA_LIMITS:{dashboard:{upcomingEvents:4,recentMoments:3}},calendarService:{},momentsService:{},familyHomeWarmCache:{update:track},
   setUpcomingBase:track,setUpcomingHasMoreBase:track,setEventsLoading:noop,setYearlyEvents:track,setRecentMoments:track,setMomentsHaveMore:track,setMomentsLoading:noop,setError:track};
  args.dispose=undefined;
  new Function(...Object.keys(args),ts.transpile(body,{target:ts.ScriptTarget.ES2022}))(...Object.values(args));
  return {registered,updates,stops,dispose:args.dispose};
 }
 const ref={current:null};assert.equal(install(null,ref).registered.length,0);
 ref.current='epoch-1';const old=install('epoch-1',ref);assert.equal(old.registered.length,3);
 assert.ok(old.registered[0].key.includes('epoch-1'));assert.ok(old.registered[2].key.includes('epoch-1'));
 const page={items:[],hasMore:false};old.registered[0].onData(page);old.registered[1].onData([]);old.registered[2].onData(page);
 assert.ok(old.updates.length>0);const previous=old.updates.length;
 ref.current=null;for(const owner of old.registered){owner.onData(page);owner.onError(Error('retired'))}
 assert.equal(old.updates.length,previous);old.dispose();assert.equal(old.stops.length,3);
 ref.current='epoch-2';const fresh=install('epoch-2',ref);
 assert.equal(fresh.registered.length,3);assert.notEqual(fresh.registered[0].key,old.registered[0].key);assert.notEqual(fresh.registered[2].key,old.registered[2].key);
 const inactive=install('epoch-2',ref,false);for(const owner of inactive.registered)owner.onError(Error('inactive'));assert.equal(inactive.updates.length,0);
});

// CP14: execute the exact Home card handlers through the native navigation contract.
test('CP14 recent Home Moment opens the selected scoped post; section opens general feed',()=>{
 const fs=require('node:fs'),ts=require('typescript');
 const home=fs.readFileSync(require.resolve('../../../src/app/(tabs)/index.tsx'),'utf8');
 const source=home.slice(home.indexOf('const HomeMomentsIsland ='),home.indexOf('const HomeMembersIsland ='));
 assert.ok(source.includes('DashboardMomentCard'));
 assert.ok(home.includes('<HomeMomentsIsland moments={recentMoments} loading={momentsLoading} familyId={activeFamilyId} />'));
 const calls=[],router={push:href=>calls.push(['push',href]),navigate:href=>calls.push(['navigate',href])};
 const h=(type,props,...children)=>({type,props,children:children.flat(Infinity).filter(x=>x&&typeof x==='object')});
 const adapters={memo:f=>f,useA3LegacyStyles:()=>({}),styles:{},useRouter:()=>router,h,
  View:'View',BloomSectionHeader:'Header',DashboardMomentCard:'Card',HomeSectionSkeleton:'Skeleton',BloomEmptyState:'Empty'};
 const output=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,jsxFactory:'h'}}).outputText;
 const render=new Function(...Object.keys(adapters),output+'\nreturn HomeMomentsIsland;')(...Object.values(adapters));
 const collect=node=>[node,...node.children.flatMap(collect)];
 const posts=[{id:'a',familyId:'f'},{id:'b',familyId:'f'},{id:'foreign',familyId:'other'},{id:'',familyId:'f'}];
 const rendered=collect(render({moments:posts,loading:false,familyId:'f'}));
 const cards=rendered.filter(x=>x.type==='Card');assert.equal(cards.length,4);assert.equal(calls.length,0);
 cards[1].props.onPress();cards[0].props.onPress();cards[2].props.onPress();cards[3].props.onPress();
 rendered.find(x=>x.type==='Header').props.onAction();
 const missingScope=collect(render({moments:[posts[0]],loading:false,familyId:null}));missingScope.find(x=>x.type==='Card').props.onPress();
 assert.deepEqual(calls,[['navigate',{pathname:'/(tabs)/moments',params:{highlightMomentId:'b',highlightFamilyId:'f'}}],['navigate',{pathname:'/(tabs)/moments',params:{highlightMomentId:'a',highlightFamilyId:'f'}}],['push','/moments']]);
 const feed=fs.readFileSync(require.resolve('../../../src/app/(tabs)/moments.tsx'),'utf8');
 assert.ok(feed.includes('if (highlightFamilyId && highlightFamilyId !== activeFamilyId) return;'));
 assert.ok(feed.indexOf('if (existingIndex >= 0)')<feed.indexOf('const targetPromise=momentDeepLinkCache.getPending'));
});
