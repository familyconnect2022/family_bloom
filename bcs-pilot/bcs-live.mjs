// Single foreground polling transport; no Firebase credentials or business API.
import {accept,MAX_BYTES} from './bcs-core.mjs';
export function parsePair(raw){
 const p=JSON.parse(raw);if(!p||Object.keys(p).sort().join(',')!=='endpoint,expiresAt,token'||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=Date.now()||typeof p.token!=='string'||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(p.token)||p.token.length>512||typeof p.endpoint!=='string'||!/^https:\/\/[a-z0-9.-]+\/api\/bcs-read$/.test(p.endpoint))throw Error('Invalid or expired pairing');return p;
}
export function connect({pair,initial,onValue,onStatus,fetcher=fetch,visible=()=>true,interval=2000}){
 let current=initial,stopped=false,timer,controller,epoch=0;
 function stop(){stopped=true;epoch++;clearTimeout(timer);controller?.abort();}
 async function run(){
  if(stopped)return;
  if(Date.now()>=pair.expiresAt){stop();onStatus('denied');return;}
  if(!visible()){timer=setTimeout(run,interval);return;}
  const ticket=++epoch;controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),8000);
  try{
   const r=await fetcher(pair.endpoint,{method:'GET',headers:{Authorization:'Bearer '+pair.token,'If-None-Match':'"'+current.revision+'-'+current.sha256+'"'},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
   if(stopped||ticket!==epoch)return;
   if(r.url&&r.url!==pair.endpoint)throw Error('Unexpected endpoint');
   if(r.status===401||r.status===403){stop();onStatus('denied');return;}
   if(r.status===304){onStatus('ready');return;}
   if(!r.ok)throw Error('Connection');
   const body=await r.text();if(body.length>MAX_BYTES+2000)throw Error('Oversize');
   const next=accept(current,JSON.parse(body));if(stopped||ticket!==epoch)return;
   if(next!==current){current=next;onValue(next);}onStatus('ready');
  }catch{if(!stopped&&ticket===epoch)onStatus('stale');}
  finally{clearTimeout(timeout);if(!stopped&&ticket===epoch)timer=setTimeout(run,interval);}
 }
 void run();return stop;
}
