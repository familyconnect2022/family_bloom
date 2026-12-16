'use strict';
// C10 shared policy: freshness is not authorization. No storage or transport.
function isCacheFresh(at,now,ttl){
 return Number.isFinite(at)&&Number.isFinite(now)&&Number.isFinite(ttl)&&ttl>0&&now>=at&&now-at<ttl;
}
function isAuthorizationError(error){
 const code=typeof error?.code==='string'?error.code.toLowerCase():'';
 return ['permission-denied','unauthenticated','firestore/permission-denied','firestore/unauthenticated'].includes(code);
}
// Only explicit server metadata may settle an optimistic mutation.
function isServerConfirmed(metadata){
 return metadata?.fromCache===false&&metadata?.hasPendingWrites===false;
}
module.exports={isCacheFresh,isAuthorizationError,isServerConfirmed};
