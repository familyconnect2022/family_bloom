'use strict';

// The marker parser follows Web src/media/imageMetadata.cjs. React Native's
// Blob implementation cannot assemble typed arrays, so emit bytes directly.
function sanitized(source, parts) {
 const bytes = new Uint8Array(parts.reduce((size, part) => size + part.byteLength, 0));
 let offset = 0;
 for (const part of parts) {
  bytes.set(part, offset);
  offset += part.byteLength;
 }
 return {type:source.type, bytes};
}

function jpegOrientation(bytes, start, end) {
 const tiff = start + 6;
 if (end - tiff < 8) return 1;
 const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
 const le = d.getUint16(tiff) === 0x4949;
 if (!le && d.getUint16(tiff) !== 0x4d4d || d.getUint16(tiff + 2, le) !== 42) return 1;
 const ifd = tiff + d.getUint32(tiff + 4, le);
 if (ifd + 2 > end) return 1;
 for (let p = ifd + 2, n = d.getUint16(ifd, le); n > 0 && p + 12 <= end; n--, p += 12) {
  if (d.getUint16(p, le) === 274 && d.getUint16(p+2, le) === 3 && d.getUint32(p+4, le) === 1) {
   const value = d.getUint16(p+8, le);
   return value >= 1 && value <= 8 ? value : 1;
  }
 }
 return 1;
}

function stripJpeg(blob, b) {
 const parts = [b.subarray(0,2)];
 let removed = false;
 for (let p = 2; p < b.length;) {
  const begin = p;
  if (b[p++] !== 255) break;
  while (b[p] === 255) p++;
  const marker = b[p++];
  if (marker === 0xda || marker === 0xd9) {
   if (!removed) return blob;
   parts.push(b.subarray(begin));
   return sanitized(blob, parts);
  }
  if (p+2 > b.length) break;
  const end = p+(b[p]*256+b[p+1]);
  if (end < p+2 || end > b.length) break;
  if (marker === 0xe1 || marker === 0xed || marker === 0xfe) {
   removed = true;
   if (marker === 0xe1 && String.fromCharCode(...b.subarray(p+2,p+8)) === 'Exif\0\0') {
    const orientation = jpegOrientation(b,p+2,end);
    if (orientation !== 1) parts.push(Uint8Array.of(255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,orientation,0,0,0,0,0,0,0));
   }
  } else parts.push(b.subarray(begin,end));
  p = end;
 }
 throw Error('Ảnh JPEG không hợp lệ.');
}

function stripPng(blob,b) {
 const d = new DataView(b.buffer,b.byteOffset,b.byteLength), parts=[b.subarray(0,8)];
 let animated=false, removed=false;
 for(let p=8;p+12<=b.length;){
  const end=p+12+d.getUint32(p), tag=String.fromCharCode(...b.subarray(p+4,p+8));
  if(end>b.length)break;
  animated ||= tag==='acTL';
  if(['tEXt','iTXt','zTXt','tIME'].includes(tag))removed=true;
  else if(tag==='eXIf') {
   // Remove the entire chunk while retaining orientation when the chunk supplies it.
   const padded=Uint8Array.of(69,120,105,102,0,0,...b.subarray(p+8,Math.min(end-4,p+184)));
   if(jpegOrientation(padded,0,padded.length)!==1)throw Error('Ảnh PNG có hướng đặc biệt. Hãy xuất lại ảnh đã xoay đúng hướng.');
   removed=true;
  } else parts.push(b.subarray(p,end));
  if(tag==='IEND')return {blob:removed||end!==b.length?sanitized(blob, parts):blob,animated};
  p=end;
 }
 throw Error('Ảnh PNG không hợp lệ.');
}

function stripWebp(blob,b) {
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength), header=b.slice(0,12), parts=[header];
 let animated=false, removed=false, size=12;
 const length=d.getUint32(4,true)+8;
 if(length>b.length)throw Error('Ảnh WebP không hợp lệ.');
 for(let p=12;p<length;){
  if(p+8>length)throw Error('Ảnh WebP không hợp lệ.');
  const n=d.getUint32(p+4,true), end=p+8+n+(n%2), tag=String.fromCharCode(...b.subarray(p,p+4));
  if(end>length)throw Error('Ảnh WebP không hợp lệ.');
  animated||=tag==='ANIM';
  if(tag==='EXIF'||tag==='XMP '){
   if(tag==='EXIF'){
    const raw=b.subarray(p+8,p+8+n);
    const prefix=String.fromCharCode(...raw.subarray(0,6))==='Exif\0\0';
    const exif=prefix?raw:Uint8Array.of(69,120,105,102,0,0,...raw.subarray(0,176));
    if(jpegOrientation(exif,0,exif.length)!==1)throw Error('Ảnh WebP có hướng đặc biệt. Hãy xuất lại ảnh đã xoay đúng hướng.');
   }
   removed=true;
  }else{
   let part=b.subarray(p,end);
   if(tag==='VP8X'&&n===10){part=b.slice(p,end);part[8]&=~12;}
   parts.push(part);size+=part.length;
  }
  p=end;
 }
 if(!removed&&length===b.length)return {blob,animated};
 new DataView(header.buffer).setUint32(4,size-8,true);
 return {blob:sanitized(blob, parts),animated};
}

function stripGif(blob,b) {
 const tableSize=flags=>flags&128?3*2**((flags&7)+1):0;
 let p=13+tableSize(b[10]);
 const parts=[b.subarray(0,p)];
 let removed=false;
 const subBlocks=()=>{
  while(p<b.length){
   const count=b[p++];
   if(!count)return;
   p+=count;
  }
  throw Error('Ảnh GIF không hợp lệ.');
 };
 while(p<b.length){
  const begin=p,tag=b[p++];
  if(tag===0x3b){
   if(!removed&&p===b.length)return blob;
   parts.push(b.subarray(begin,p));
   return sanitized(blob, parts);
  }
  if(tag===0x2c){
   if(p+9>b.length)break;
   p+=9+tableSize(b[p+8])+1;
   subBlocks();parts.push(b.subarray(begin,p));continue;
  }
  if(tag!==0x21||p>=b.length)break;
  const label=b[p++];
  const application=label===0xff?String.fromCharCode(...b.subarray(p+1,p+1+b[p])):'';
  subBlocks();
  if(label===0xf9||label===0x01||['NETSCAPE2.0','ANIMEXTS1.0','ICCRGBG1012'].includes(application))parts.push(b.subarray(begin,p));
  else removed=true;
 }
 throw Error('Ảnh GIF không hợp lệ.');
}

async function privateImage(blob) {
 const bytes=new Uint8Array(await blob.arrayBuffer());
 const signature=(start,end)=>String.fromCharCode(...bytes.subarray(start,end));
 if(blob.type==='image/jpeg'&&bytes[0]===255&&bytes[1]===216)return {blob:stripJpeg(blob,bytes),animated:false};
 if(blob.type==='image/png'&&signature(0,8)==='\x89PNG\r\n\x1a\n')return stripPng(blob,bytes);
 if(blob.type==='image/webp'&&signature(0,4)==='RIFF'&&signature(8,12)==='WEBP'&&bytes.length>=12)return stripWebp(blob,bytes);
 if(blob.type==='image/gif'&&['GIF87a','GIF89a'].includes(signature(0,6)))return {blob:stripGif(blob,bytes),animated:true};
 throw Error('Định dạng ảnh không khớp với nội dung tệp.');
}

module.exports={privateImage};
