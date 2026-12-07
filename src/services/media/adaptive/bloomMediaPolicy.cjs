'use strict';
// Versioned, platform-neutral policy; native adapters can implement the same contract.
const KB=1024;
const profiles=Object.freeze(Object.fromEntries(Object.entries({content:{max:1920,target:600*KB,q:.89,min:.74,floor:.72},diagram:{max:2048,target:900*KB,q:.95,min:.88,floor:.9},cover:{max:1280,target:300*KB,q:.88,min:.72,floor:.65},thumb:{max:480,target:80*KB,q:.84,min:.64,floor:.65},moment:{max:2048,target:800*KB,q:.9,min:.75,floor:.75},avatar:{max:480,target:80*KB,q:.88,min:.74,floor:.75},comment:{max:1920,target:600*KB,q:.92,min:.8,floor:.75},document:{max:2600,target:900*KB,q:.96,min:.9,floor:.9}}).map(([k,v])=>[k,Object.freeze(v)])));
const limits=Object.freeze({learningUploadBytes:2*1024*1024,inputBytes:20*1024*1024,inputPixels:60e6});
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
// x/y describe the fraction of available travel; zoom=1 fits the entire crop frame.
function cropRect(width,height,{x=.5,y=.5,zoom=1}={},ratio=16/9){
 if(![width,height,ratio,x,y,zoom].every(Number.isFinite)||width<=0||height<=0||ratio<=0)throw Object.assign(Error('INVALID_IMAGE'),{code:'INVALID_IMAGE'});
 zoom=clamp(zoom,1,4);const w=Math.min(width,height*ratio)/zoom,h=w/ratio;
 return {x:(width-w)*clamp(x,0,1),y:(height-h)*clamp(y,0,1),w,h};
}
const adaptivePolicyVersion='adaptive-v1';
const videoPolicy=Object.freeze({inputBytes:100*1024*1024,maxDuration:180,maxTranscodePixels:3840*2160,videoBytes:70*1024*1024,draftBytes:32*1024*1024});
module.exports={version:1,adaptivePolicyVersion,profiles,limits,videoPolicy,cropRect};
