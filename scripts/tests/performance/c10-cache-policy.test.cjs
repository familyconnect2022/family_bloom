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
