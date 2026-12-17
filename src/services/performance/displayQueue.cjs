'use strict';
// Only idempotent display reads. No credentials, mutation or authorization queue.
function createDisplayQueue(budget=()=>4,clock=Date.now){
 const jobs=new Map(),waiting=[];
 let active=0,epoch=0;
 const stale=()=>Error('DISPLAY_SCOPE_CHANGED');
 function pump(){
  const limit=Math.max(1,Math.min(6,budget()||1));
  while(waiting.length&&active<limit){
   const now=clock();
   const score=j=>Math.max(0,j.priority-Math.floor(Math.max(0,now-j.at)/1500));
   waiting.sort((a,b)=>score(a)-score(b)||a.at-b.at);
   const job=waiting.shift();
   active++;
   let settled=false;
   const timer=setTimeout(()=>finish(false,Error('DISPLAY_READ_TIMEOUT')),30000);
   job.cancel=()=>finish(false,stale());
   Promise.resolve().then(()=>{
    if(job.epoch!==epoch)throw stale();
    return job.work();
   }).then(value=>finish(true,value),error=>finish(false,error));
   function finish(ok,value){
    if(settled)return;
    settled=true;
    clearTimeout(timer);
    if(jobs.get(job.key)===job)jobs.delete(job.key);
    if(job.epoch!==epoch)return job.reject(stale());
    active--;
    if(ok)job.resolve(value);
    else job.reject(value);
    pump();
   }
  }
 }
 function read(parts,work,priority=1){
  const key=JSON.stringify(parts),existing=jobs.get(key);
  if(existing){existing.priority=Math.min(priority,existing.priority);return existing.promise;}
  if(waiting.length>=128)return Promise.reject(Error('DISPLAY_QUEUE_FULL'));
  const job={key,epoch,work,priority,at:clock()};
  job.promise=new Promise((resolve,reject)=>Object.assign(job,{resolve,reject}));
  jobs.set(key,job);waiting.push(job);pump();
  return job.promise;
 }
 function reset(){
  epoch++;
  active=0;
  for(const j of jobs.values())j.cancel?j.cancel():j.reject(stale());
  jobs.clear();waiting.length=0;
 }
 return {read,reset,pump};
}
const displayQueue=createDisplayQueue(()=>{
 if(typeof document!=='undefined'&&document.hidden)return 1;
 const link=globalThis.navigator?.connection;
 if(link?.saveData||['slow-2g','2g','3g'].includes(link?.effectiveType))return 2;
 return 4;
});
module.exports={createDisplayQueue,displayQueue};
