// Single foreground polling transport; no Firebase credentials or business API.
import {accept,MAX_BYTES} from './bcs-core.mjs';
const endpoint='https://family-bloom-theme-test.vercel.app/api/bcs-read';
export function parsePair(raw){
 if(raw.length>2048)throw Error('invalid');
 const p=JSON.parse(raw);if(Number.isSafeInteger(p?.expiresAt)&&p.expiresAt<=Date.now())throw Error('expired');
 if(!p||Object.keys(p).sort().join(',')!=='endpoint,expiresAt,token'||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=Date.now()||typeof p.token!=='string'||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(p.token)||p.token.length>512||p.endpoint!==endpoint)throw Error('invalid');
 return p;
}
export function connect({pair,initial,onValue,onStatus,fetcher=fetch,visible=()=>true,interval=2000}){
 const session=parsePair(JSON.stringify(pair));
 let current=initial,stopped=false,timer,controller,conditional=false,allowConditional=true;
 function stop(){stopped=true;clearTimeout(timer);controller?.abort();}
 function ended(){
  if(!stopped&&Date.now()>=session.expiresAt){stop();onStatus('expired');}
  return stopped;
 }
 async function run(){
  if(ended())return;
  if(!visible()){timer=setTimeout(run,interval);return;}
  controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),8000);
  let reason='network';
  try{
   const headers={Authorization:'Bearer '+session.token};
   if(conditional)headers['If-None-Match']='"'+current.revision+'-'+current.sha256+'"';
   const r=await fetcher(endpoint,{method:'GET',headers,credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
   if(ended())return;
   if(r.url&&r.url!==endpoint)throw Error('Unexpected endpoint');
   if(r.status===401||r.status===403){stop();onStatus('denied');return;}
   if(conditional&&r.status===304){onStatus('ready');return;}
   if(!r.ok){reason='http '+r.status;throw Error('Connection');}
   const body=await r.text();
   if(ended())return;
   reason='invalid';
   if(body.length>MAX_BYTES+2000)throw Error('Oversize');
   // The bundled fixture is not proof of the server's current revision.
   const next=accept(current,JSON.parse(body));
   if(next!==current){onValue(next);current=next;}
   conditional=allowConditional;
   onStatus('ready');
  }catch{
   if(conditional&&(reason==="network"||reason==="invalid"))allowConditional=false;
   conditional=false;
   if(!ended())onStatus('stale',controller.signal.aborted?'timeout':reason);
  }finally{
   clearTimeout(timeout);
   if(!stopped)timer=setTimeout(run,interval);
  }
 }
 void run();return stop;
}

