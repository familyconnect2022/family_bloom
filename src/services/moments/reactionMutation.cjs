'use strict';
// C10: set desired state, never toggle at the transport boundary.
// Pure projection shared by the optimistic view and authoritative transaction.
function reactionPlan(counts,before,desired){
 const known=k=>typeof k==='string'&&Object.prototype.hasOwnProperty.call(counts,k);
 const prior=known(before)?before:null;
 if(desired!==null&&!known(desired))throw Error('INVALID_REACTION');
 if(prior===desired)return {changed:false,counts};
 const next={...counts};
 if(prior)next[prior]=Math.max(0,next[prior]-1);
 if(desired)next[desired]+=1;
 return {changed:true,counts:next};
}
module.exports={reactionPlan};
