'use strict';
// Bound eager native mounts across an article, not only inside each TeX expression.
// Keep original content visible as text beyond the budget; never mutate stored JSON.
function createArticleFormulaBudget(maxCount=80,maxUnits=6000){
 let count=0,units=0;
 return tex=>{
  if(typeof tex!=='string'||tex.length>2400||count>=maxCount||units+tex.length>maxUnits)return false;
  count++;units+=tex.length;return true;
 };
}
module.exports={createArticleFormulaBudget};
