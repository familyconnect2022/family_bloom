'use strict';
const {isAuthorizationError}=require('./cachePolicy.cjs');
// A reserved comment ID proves idempotency only when the stored payload matches.
function assertCommentReplay(existing,uid,text){
 if(!existing||existing.authorUid!==uid||existing.text!==text)
  throw Object.assign(Error('COMMENT_ID_CONFLICT'),{code:'COMMENT_ID_CONFLICT'});
}
function isDefiniteCommentFailure(error){
 return isAuthorizationError(error)||['AUTH_CHANGED','COMMENT_ID_CONFLICT','COMMENT_EMPTY','COMMENT_ID_INVALID','MOMENT_NOT_FOUND'].some(code=>error?.code===code||error?.message===code);
}
function acquireCommentFlight(active,id){
 if(active.has(id))return false;
 active.add(id);return true;
}
// Query identity preserves the exact bound and SDK metadata subscription mode.
function commentQueryParameters(postId,pageSize,includeMetadataChanges,authorizationScope=''){
 return [postId,pageSize,'createdAt','desc',!!includeMetadataChanges,authorizationScope];
}
// Local SDK data remains display-only; only explicit server metadata is an ACK.
function commentSnapshot(rows,metadata){
 return {rows,confirmed:metadata?.fromCache===false&&metadata?.hasPendingWrites===false};
}
function deliverCommentSnapshot(snapshot,onData,onConfirmed){
 onData(snapshot.rows);
 if(snapshot.confirmed&&onConfirmed)onConfirmed(snapshot.rows);
}
module.exports={assertCommentReplay,isDefiniteCommentFailure,acquireCommentFlight,commentQueryParameters,commentSnapshot,deliverCommentSnapshot};
