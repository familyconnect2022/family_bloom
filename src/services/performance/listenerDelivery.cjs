'use strict';
// Subscriber failures are not transport failures. Never expose payloads in logs.
function notifyError(onError,error){
 if(!onError)return;
 try{onError(error);}catch{console.warn('[BloomRealtime] subscriber error handler failed');}
}
function notifyData(onData,onError,value){
 try{onData(value);}catch(error){notifyError(onError,error);}
}
function stopListener(stop){
 if(typeof stop!=='function')return;
 try{stop();}catch{console.warn('[BloomRealtime] transport cleanup failed');}
}
module.exports={notifyData,notifyError,stopListener};
