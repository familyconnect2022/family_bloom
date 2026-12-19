'use strict';
// Compact private image payloads in memory; no disk, object URLs or dependencies.
const MAX=2097152,alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',formats=new Set(['png','jpeg','webp','gif']);
function dataInfo(value){
 if(typeof value!=='string'||value.length>2800000)return null;
 const m=/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!m||m[2].length%4!==0)return null;
 const bytes=m[2].length/4*3-(m[2].endsWith('==')?2:m[2].endsWith('=')?1:0);
 return bytes>0&&bytes<=MAX?{format:m[1],bytes}:null;
}
function validBinary(value){return !!value&&formats.has(value.format)&&value.data instanceof Uint8Array&&value.data.byteLength>0&&value.data.byteLength<=MAX;}
// Only fixed alphabet indices are retained. dataInfo validates the input first.
// Padding entries are zero, and writes are bounded by the decoded length.
const decodeTable=new Uint8Array(128);
for(let i=0;i<alphabet.length;i++)decodeTable[alphabet.charCodeAt(i)]=i;
function fromDataUrl(value){
 const info=dataInfo(value);if(!info)return null;
 const start=value.indexOf(',')+1,out=new Uint8Array(info.bytes);let j=0;
 for(let i=start;i<value.length;i+=4){
  const a=decodeTable[value.charCodeAt(i)],b=decodeTable[value.charCodeAt(i+1)],c=decodeTable[value.charCodeAt(i+2)],d=decodeTable[value.charCodeAt(i+3)];
  const n=(a<<18)|(b<<12)|(c<<6)|d;
  out[j++]=n>>>16;if(j<out.length)out[j++]=n>>>8;if(j<out.length)out[j++]=n;
 }
 return {format:info.format,data:out};
}
// Bound intermediate strings on runtimes without Uint8Array.toBase64.
// Only the public alphabet survives between conversions.
const codes=Array.from(alphabet,c=>c.charCodeAt(0));
function toDataUrl(value){
 if(!validBinary(value))throw Error('INVALID_IMAGE');
 const b=value.data;if(typeof b.toBase64==='function')return 'data:image/'+value.format+';base64,'+b.toBase64();
 const parts=[],block=new Array(4096);
 let i=0;
 const stop=b.length-b.length%3;
 while(i<stop){
  const end=Math.min(stop,i+3072);
  let j=0;
  for(;i<end;i+=3){
   const n=(b[i]<<16)|(b[i+1]<<8)|b[i+2];
   block[j++]=codes[n>>>18];block[j++]=codes[(n>>>12)&63];
   block[j++]=codes[(n>>>6)&63];block[j++]=codes[n&63];
  }
  parts.push(String.fromCharCode.apply(null,j===block.length?block:block.slice(0,j)));
 }
 if(i<b.length){
  const n=(b[i]<<16)|((b[i+1]??0)<<8);
  parts.push(alphabet[n>>>18]+alphabet[(n>>>12)&63]+(i+1<b.length?alphabet[(n>>>6)&63]:'=')+'=');
 }
 return 'data:image/'+value.format+';base64,'+parts.join('');
}
function responseImage(result){return validBinary(result?.imageBytes)?result.imageBytes:fromDataUrl(result?.dataUrl);}
async function readNativeBinaryImage(response){
 const type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase(),format=type?.startsWith('image/')?type.slice(6):'';
 const declared=response.headers.get('content-length');
 const fail=()=>Object.assign(Error('INVALID_IMAGE'),{code:'INVALID_IMAGE'});
 if(!formats.has(format)||declared!==null&&(!/^\d+$/.test(declared)||Number(declared)<1||Number(declared)>MAX))throw fail();
 const reader=response.body?.getReader();if(!reader)throw fail();
 // For a validated declared length, copy directly into the bounded destination.
 // Keep the original bounded chunk fallback for responses without Content-Length.
 const expected=declared===null?null:Number(declared),direct=expected===null?null:new Uint8Array(expected),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array))throw fail();const next=size+value.byteLength;if(next>MAX||expected!==null&&next>expected)throw fail();if(direct)direct.set(value,size);else chunks.push(value);size=next;}}
 finally{try{await reader.cancel();}catch{}}
 if(!size||expected!==null&&expected!==size)throw fail();
 if(direct)return {format,data:direct};
 const data=new Uint8Array(size);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength;}
 return {format,data};
}
module.exports={dataInfo,validBinary,fromDataUrl,toDataUrl,responseImage,readNativeBinaryImage};
