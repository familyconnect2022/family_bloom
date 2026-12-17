'use strict';
const tabs=new Set(['home','moments','planner','family','play','learning','garden','notifications']),states=new Set(['loading','ready','cached','error','static']);
function createTabReadiness(){
 let sequence=0;const values=new Map();
 function commit(scope,tab,state,criticalReady){if(!scope||!tabs.has(tab)||!states.has(state))return null;const token=++sequence;values.set(tab,{scope,token,state,frameOpportunity:false,...(typeof criticalReady==='boolean'?{criticalReady}:{})});return token;}
 function frame(scope,tab,token){const x=values.get(tab);if(x?.scope===scope&&x.token===token)x.frameOpportunity=true;}
 function clear(scope,tab,token){const x=values.get(tab);if(x?.scope===scope&&x.token===token)values.delete(tab);}
 function read(scope,tab){const x=values.get(tab);return x?.scope===scope?{token:x.token,state:x.state,frameOpportunity:x.frameOpportunity,...(typeof x.criticalReady==='boolean'?{criticalReady:x.criticalReady}:{})}:null;}
 return {commit,frame,clear,read};
}
const tabReadiness=createTabReadiness();
module.exports={createTabReadiness,tabReadiness};
