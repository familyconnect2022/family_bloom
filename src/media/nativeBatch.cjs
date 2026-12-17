'use strict';
const LIMIT=3*1024*1024,MAX_FRAME=LIMIT+2052,types=new Set(['image/png','image/jpeg','image/webp','image/gif']);
const validId=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const fail=()=>Object.assign(Error('INVALID_IMAGE_BATCH'),{code:'INVALID_IMAGE_BATCH'});
async function readArticleBatch(response,ids,clock=Date.now){
 if(!Array.isArray(ids)||ids.length<2||ids.length>3||ids.some(id=>!validId(id))||new Set(ids).size!==ids.length)throw fail();
 const started=clock(),declared=response.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)<5||Number(declared)>MAX_FRAME))throw fail();
 const reader=response.body?.getReader();if(!reader)throw fail();
 const parts=[];let size=0;
 try{for(;;){const part=await reader.read();if(part.done)break;if(!(part.value instanceof Uint8Array))throw fail();size+=part.value.byteLength;if(size>MAX_FRAME||declared!==null&&size>Number(declared))throw fail();parts.push(part.value);}}
 finally{try{await reader.cancel();}catch{}}
 if(size<5||declared!==null&&Number(declared)!==size)throw fail();
 const bodyMs=Math.max(0,clock()-started),conversionStarted=clock(),frame=new Uint8Array(size);let at=0;
 for(const part of parts){frame.set(part,at);at+=part.byteLength;}
 const length=new DataView(frame.buffer).getUint32(0);if(length<1||length>2048||4+length>=size)throw fail();
 let manifest;try{manifest=JSON.parse(String.fromCharCode(...frame.subarray(4,4+length)));}catch{throw fail();}
 if(manifest?.v!==1||!Array.isArray(manifest.images)||manifest.images.length!==ids.length)throw fail();
 let offset=4+length,total=0;
 for(let i=0;i<ids.length;i++){const item=manifest.images[i];if(item?.assetId!==ids[i]||!types.has(item.contentType)||!Number.isSafeInteger(item.bytes)||item.bytes<1||item.bytes>2097152)throw fail();total+=item.bytes;}
 if(total>LIMIT||offset+total!==size)throw fail();
 const images=manifest.images.map(item=>{const data=frame.slice(offset,offset+item.bytes);offset+=item.bytes;return {assetId:item.assetId,imageBytes:{format:item.contentType.slice(6),data}};});
 return {value:{ok:true,images},bodyMs,conversionMs:Math.max(0,clock()-conversionStarted),size:total};
}
module.exports={readArticleBatch};
