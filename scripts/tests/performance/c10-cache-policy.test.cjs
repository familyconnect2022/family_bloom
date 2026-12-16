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
