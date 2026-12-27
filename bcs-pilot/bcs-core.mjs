// BCS schema 1: bounded declarative Button pilot. No network or executable code.
export const VERSION=1;
export const MAX_BYTES=100000;
const fail=message=>{throw new Error('BCS: '+message)};
const check=(ok,message)=>{if(!ok)fail(message)};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const keys=(v,k)=>obj(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const id=v=>typeof v==='string'&&/^[a-z][a-z0-9.-]{0,63}$/.test(v);
const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const num=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const png=/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/;
// UTF-8 to portable SHA-256. No native crypto dependency (Metro and browser parity).
export function sha256(s){
 const a=[];for(const c of s){const n=c.codePointAt(0);if(n<128)a.push(n);else if(n<2048)a.push(192|n>>6,128|n&63);else if(n<65536)a.push(224|n>>12,128|n>>6&63,128|n&63);else a.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|n&63);}
 const bit=a.length*8;a.push(128);while(a.length%64!==56)a.push(0);for(let i=7;i>=0;i--)a.push(Math.floor(bit/2**(8*i))&255);
 const k=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
 const h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],r=(v,n)=>(v>>>n)|(v<<(32-n));
 for(let off=0;off<a.length;off+=64){const w=new Int32Array(64);for(let i=0;i<16;i++){const j=off+i*4;w[i]=a[j]<<24|a[j+1]<<16|a[j+2]<<8|a[j+3];}for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=w[i-16]+(r(x,7)^r(x,18)^(x>>>3))+w[i-7]+(r(y,17)^r(y,19)^(y>>>10));}
 let [A,B,C,D,E,F,G,H]=h;for(let i=0;i<64;i++){const t1=(H+(r(E,6)^r(E,11)^r(E,25))+((E&F)^(~E&G))+k[i]+w[i])|0,t2=((r(A,2)^r(A,13)^r(A,22))+((A&B)^(A&C)^(B&C)))|0;H=G;G=F;F=E;E=(D+t1)|0;D=C;C=B;B=A;A=(t1+t2)|0;}[A,B,C,D,E,F,G,H].forEach((v,i)=>h[i]=(h[i]+v)|0);}
 return h.map(v=>(v>>>0).toString(16).padStart(8,'0')).join('');
}
export function canonical(v){if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(obj(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
function style(s){check(keys(s,['background','foreground','border','radius','padding','gap'])&&color(s.background)&&color(s.foreground)&&color(s.border)&&num(s.radius,0,32)&&num(s.padding,8,24)&&num(s.gap,0,12),'invalid class');}
export function validateDesign(d){
 check(keys(d,['kind','schemaVersion','classes','components','assets'])&&d.kind==='bloom-bcs-test'&&d.schemaVersion===1,'schema');
 check(JSON.stringify(d).length<=MAX_BYTES,'size');
 check(obj(d.classes)&&Object.keys(d.classes).length<=12,'classes');
 for(const [k,v] of Object.entries(d.classes)){check(id(k),'class id');style(v);}
 check(obj(d.assets)&&Object.keys(d.assets).length<=6,'assets');
 for(const [k,v] of Object.entries(d.assets)){
  check(/^[a-f0-9]{64}$/.test(k)&&typeof v==='string'&&v.length<=24000&&png.test(v)&&sha256(v)===k,'asset SHA or type');
  // Bounded PNG header: require 24-byte IHDR, dimensions <= 128 and valid base64 groups.
  const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',b=[];for(let i=0;i<32;i+=4){const n=(abc.indexOf(v[i])<<18)|(abc.indexOf(v[i+1])<<12)|(abc.indexOf(v[i+2])<<6)|abc.indexOf(v[i+3]);b.push(n>>16&255,n>>8&255,n&255);}
  const int=i=>b[i]*16777216+b[i+1]*65536+b[i+2]*256+b[i+3];
  check(b.slice(8,16).join(',')==='0,0,0,13,73,72,68,82'&&num(int(16),1,128)&&num(int(20),1,128),'asset dimensions');
 }
 check(obj(d.components)&&Object.keys(d.components).length>=1&&Object.keys(d.components).length<=12&&Object.hasOwn(d.components,'button.primary'),'registry');
 for(const [cid,c] of Object.entries(d.components)){
  check(id(cid)&&cid.startsWith('button.')&&keys(c,['kind','classId','tree'])&&c.kind==='button'&&id(c.classId)&&Object.hasOwn(d.classes,c.classId),'component contract');
  const t=c.tree;check(keys(t,['id','type','children'])&&id(t.id)&&t.type==='row'&&Array.isArray(t.children)&&t.children.length>=1&&t.children.length<=5,'root');
  const seen=new Set([t.id]);let labels=0;
  for(const n of t.children){
   check(obj(n)&&id(n.id)&&!seen.has(n.id),'node id');seen.add(n.id);
   if(n.type==='title'){check(keys(n,['id','type']),'title keys');labels++;}
   else if(n.type==='art'){check(keys(n,['id','type','asset','size'])&&typeof n.asset==='string'&&Object.hasOwn(d.assets,n.asset)&&num(n.size,12,32),'art reference');}
   else fail('primitive not supported');
  }
  check(labels===1,'exactly one title binding');
 }
 return d;
}
export function seal(design,revision){validateDesign(design);check(num(revision,0,Number.MAX_SAFE_INTEGER),'revision');return {revision,sha256:sha256(canonical(design)),design};}
export function accept(current,next){
 check(keys(next,['revision','sha256','design']),'envelope');const verified=seal(next.design,next.revision);check(verified.sha256===next.sha256,'checksum');
 if(current&&next.revision<current.revision)fail('stale revision');
 if(current&&next.revision===current.revision){check(current.sha256===next.sha256,'revision conflict');return current;}
 return verified;
}
export function plan(envelope,cid='button.primary'){const c=envelope.design.components[cid];check(c,'CID');return {style:envelope.design.classes[c.classId],nodes:c.tree.children.map(n=>n.type==='art'?{...n,uri:'data:image/png;base64,'+envelope.design.assets[n.asset]}:n),nodeCount:1+c.tree.children.length};}
export function patch(current,change){
 check(keys(change,['baseRevision','design'])&&change.baseRevision===current.revision,'revision lease');
 return seal(change.design,current.revision+1);
}
