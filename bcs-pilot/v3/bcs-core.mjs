// BCS schema 1: bounded declarative Button pilot. No network or executable code.
export const VERSION=2;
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
 return sha256Bytes(Uint8Array.from(a));
}
export function sha256Bytes(bytes){
 check(bytes instanceof Uint8Array,'hash bytes');const a=Array.from(bytes);
 const bit=a.length*8;a.push(128);while(a.length%64!==56)a.push(0);for(let i=7;i>=0;i--)a.push(Math.floor(bit/2**(8*i))&255);
 const k=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
 const h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],r=(v,n)=>(v>>>n)|(v<<(32-n));
 for(let off=0;off<a.length;off+=64){const w=new Int32Array(64);for(let i=0;i<16;i++){const j=off+i*4;w[i]=a[j]<<24|a[j+1]<<16|a[j+2]<<8|a[j+3];}for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=w[i-16]+(r(x,7)^r(x,18)^(x>>>3))+w[i-7]+(r(y,17)^r(y,19)^(y>>>10));}
 let [A,B,C,D,E,F,G,H]=h;for(let i=0;i<64;i++){const t1=(H+(r(E,6)^r(E,11)^r(E,25))+((E&F)^(~E&G))+k[i]+w[i])|0,t2=((r(A,2)^r(A,13)^r(A,22))+((A&B)^(A&C)^(B&C)))|0;H=G;G=F;F=E;E=(D+t1)|0;D=C;C=B;B=A;A=(t1+t2)|0;}[A,B,C,D,E,F,G,H].forEach((v,i)=>h[i]=(h[i]+v)|0);}
 return h.map(v=>(v>>>0).toString(16).padStart(8,'0')).join('');
}
export function canonical(v){if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(obj(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
function style(s){check(keys(s,['background','foreground','border','radius','padding','gap'])&&color(s.background)&&color(s.foreground)&&color(s.border)&&num(s.radius,0,32)&&num(s.padding,8,24)&&num(s.gap,0,12),'invalid class');}
function validateV1(d){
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
function planV1(envelope,cid='button.primary'){const c=envelope.design.components[cid];check(c,'CID');return {style:envelope.design.classes[c.classId],nodes:c.tree.children.map(n=>n.type==='art'?{...n,uri:'data:image/png;base64,'+envelope.design.assets[n.asset]}:n),nodeCount:1+c.tree.children.length};}
export function patch(current,change){
 check(keys(change,['baseRevision','design'])&&change.baseRevision===current.revision,'revision lease');
 return seal(change.design,current.revision+1);
}

// V2 retains the v1 envelope, asset identity and revision contract.
// Regions are decorative and never own native events or accessibility.
const optional=(v,required,extra=[])=>obj(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||extra.includes(k));
const finite=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const array=(v,min,max)=>Array.isArray(v)&&v.length>=min&&v.length<=max;
const enums=(v,...xs)=>xs.includes(v);
const regions=['background','surface','frame','accent'];
const states=['selected','hover','focus','pressed','loading','disabled'];
const styleFields=['background','foreground','border','radius','padding','gap','minHeight','opacity','scale'];
const transparent=v=>v==='none'||color(v);
const defaults={background:'#45101A',foreground:'#F7EBD8',border:'#C8A252',radius:4,padding:14,gap:10,minHeight:48,opacity:1,scale:1};
function v2style(s){
 check(optional(s,[],styleFields),'v2 style keys');
 for(const [k,v] of Object.entries(s)){
  check(['background','foreground','border'].includes(k)?color(v):
   k==='opacity'?finite(v,.25,1):k==='scale'?finite(v,.94,1.06):
   k==='radius'?num(v,0,64):k==='padding'?num(v,8,32):k==='gap'?num(v,0,16):num(v,48,120),'v2 style '+k);
 }
}
function paint(v){
 if(transparent(v))return;
 check(optional(v,['type','stops'],['angle'])&&enums(v.type,'linear','radial')&&array(v.stops,2,5),'paint');
 check(v.angle===undefined||finite(v.angle,0,360),'gradient angle');
 let last=-1;for(const s of v.stops){check(keys(s,['at','color'])&&finite(s.at,0,1)&&s.at>last&&color(s.color),'gradient stop');last=s.at;}
 check(v.stops[0].at===0&&last===1,'gradient endpoints');
}
function geometry(g){
 check(optional(g,['type'],['corner','points','commands']),'geometry');
 if(enums(g.type,'rect','notched','bevel'))check(optional(g,['type'],['corner'])&&(g.corner===undefined||finite(g.corner,0,24)),'corner');
 else if(g.type==='ellipse')check(keys(g,['type']),'ellipse');
 else if(g.type==='polygon')check(keys(g,['type','points'])&&array(g.points,3,24)&&g.points.every(p=>array(p,2,2)&&p.every(x=>finite(x,0,100))),'polygon');
 else if(g.type==='path'){
  check(keys(g,['type','commands'])&&array(g.commands,2,48)&&Array.isArray(g.commands[0])&&g.commands[0][0]==='M','path');
  const sizes={M:3,L:3,Q:5,C:7,Z:1};
  for(const cmd of g.commands)check(Array.isArray(cmd)&&Object.hasOwn(sizes,cmd[0])&&cmd.length===sizes[cmd[0]]&&cmd.slice(1).every(x=>finite(x,0,100)),'path command');
 }else fail('shape type');
}
const boxOk=b=>array(b,4,4)&&b.every(x=>finite(x,0,100))&&b[2]>0&&b[3]>0&&b[0]+b[2]<=100&&b[1]+b[3]<=100;
function v2node(n,d,depth,budget,seen){
 check(depth<=4&&++budget.nodes<=(budget.maxNodes??120)&&obj(n)&&id(n.id)&&!seen.has(n.id),'node limit/id');seen.add(n.id);
 const common=['id','type'],shared=['box','opacity','transform'];
 check(n.box===undefined||boxOk(n.box),'box percentages');
 check(n.opacity===undefined||finite(n.opacity,0,1),'opacity');
 if(n.transform!==undefined){const t=n.transform;check(optional(t,[],['rotate','scale','x','y'])&&(t.rotate===undefined||finite(t.rotate,-180,180))&&(t.scale===undefined||finite(t.scale,.5,2))&&['x','y'].every(k=>t[k]===undefined||finite(t[k],-24,24)),'transform');}
 if(n.type==='shape'){
  check(optional(n,[...common,'geometry','fill'],[...shared,'strokes','effect']),'shape keys');geometry(n.geometry);paint(n.fill);
  if(n.strokes!==undefined){check(array(n.strokes,1,4),'strokes');for(const s of n.strokes){check(optional(s,['color','width','inset'],['dash'])&&color(s.color)&&finite(s.width,.5,8)&&finite(s.inset,0,18)&&(s.dash===undefined||array(s.dash,2,4)&&s.dash.every(x=>finite(x,1,12))),'stroke');}}
  if(n.effect!==undefined){const e=n.effect;check(keys(e,['type','color','size','opacity'])&&enums(e.type,'shadow','glow','inner')&&color(e.color)&&num(e.size,1,8)&&finite(e.opacity,0,.4),'effect');}
 }else if(n.type==='group'){
  check(optional(n,[...common,'children'],[...shared,'mask'])&&array(n.children,1,12),'group');
  if(n.mask!==undefined)geometry(n.mask);
  for(const child of n.children)v2node(child,d,depth+1,budget,seen);
 }else if(enums(n.type,'image','nine-slice','pattern')){
  check(typeof n.asset==='string'&&Object.hasOwn(d.assets,n.asset),'asset reference');
  if(n.type==='image')check(optional(n,[...common,'asset','fit'],shared)&&enums(n.fit,'stretch','contain','cover'),'image');
  if(n.type==='pattern'||n.type==='nine-slice'&&n.edge==='repeat')check(++budget.tiles<=(budget.maxTiles??4),'repeat budget');
  if(n.type==='pattern')check(optional(n,[...common,'asset','tile'],shared)&&array(n.tile,2,2)&&n.tile.every(x=>num(x,8,128)),'pattern tile');
  if(n.type==='nine-slice'){
   check(optional(n,[...common,'asset','slice','cornerScale','edge','center'],shared)&&array(n.slice,4,4)&&n.slice.every(x=>num(x,1,49))&&finite(n.cornerScale,.25,2)&&enums(n.edge,'stretch','repeat')&&typeof n.center==='boolean','nine-slice');
  }
 }else fail('visual primitive');
}
function checkRegions(r,d,budget,seen){
 check(optional(r,[],regions),'region keys');
 for(const nodes of Object.values(r)){check(array(nodes,0,12),'region nodes');for(const n of nodes)v2node(n,d,1,budget,seen);}
}
function checkVariant(v,d,budget,seen){check(optional(v,[],['style','regions']),'variant');if(v.style!==undefined)v2style(v.style);if(v.regions!==undefined)checkRegions(v.regions,d,budget,seen);}
function validateV2(d){
 check(keys(d,['kind','schemaVersion','classes','components','assets'])&&d.kind==='bloom-bcs-test'&&d.schemaVersion===2,'schema 2');
 check(JSON.stringify(d).length<=MAX_BYTES,'size');
 check(obj(d.classes)&&Object.keys(d.classes).length>=1&&Object.keys(d.classes).length<=12,'classes');
 // Reuse the v1 asset and native content contract without relaxing any bound.
 const v1={...d,schemaVersion:1,classes:{base:{background:defaults.background,foreground:defaults.foreground,border:defaults.border,radius:4,padding:14,gap:10}},components:{}};
 check(obj(d.components),'registry');
 for(const [cid,c] of Object.entries(d.components)){
  check(keys(c,['kind','classIds','tree'])&&array(c.classIds,1,6)&&new Set(c.classIds).size===c.classIds.length&&c.classIds.every(k=>id(k)&&Object.hasOwn(d.classes,k)),'component classes');
  const tree=c.tree;check(keys(tree,['id','type','children'])&&array(tree.children,1,5),'native row');
  const bindings=new Set();
  const native=tree.children.map(n=>{
   if(n?.type!=='slot')return n;
   check(keys(n,['id','type','name'])&&enums(n.name,'title','icon','loading')&&!bindings.has(n.name),'native binding');bindings.add(n.name);
   return n.name==='title'?{id:n.id,type:'title'}:{id:n.id,type:'slot-placeholder'};
  });
  // v1 validates row/title/art. Extra native slots are checked against the same ID set.
  const placeholders=native.filter(n=>n?.type==='slot-placeholder');
  const real=native.filter(n=>n?.type!=='slot-placeholder');
  const ids=new Set([tree.id,...real.map(n=>n?.id)]);
  for(const n of placeholders){check(id(n.id)&&!ids.has(n.id),'native node id');ids.add(n.id);}
  v1.components[cid]={kind:c.kind,classId:'base',tree:{...tree,children:real}};
 }
 validateV1(v1);
 const budget={nodes:0,tiles:0};
 for(const [k,c] of Object.entries(d.classes)){
  check(id(k)&&optional(c,[],['extends','style','regions','modes','states','animation']),'class');
  if(c.extends!==undefined)check(array(c.extends,1,4)&&new Set(c.extends).size===c.extends.length&&c.extends.every(x=>id(x)&&Object.hasOwn(d.classes,x)),'class reference');
  if(c.style!==undefined)v2style(c.style);
  const seen=new Set();if(c.regions!==undefined)checkRegions(c.regions,d,budget,seen);
  // IDs are unique within a class variant. Variants replace whole region lists.
  for(const [field,allowed] of [['modes',['light','dark']],['states',states]])if(c[field]!==undefined){
   check(optional(c[field],[],allowed),'variant keys');for(const v of Object.values(c[field]))checkVariant(v,d,budget,new Set());
  }
  if(c.animation!==undefined){let a=c.animation;check(keys(a,['type','duration','minOpacity'])&&a.type==='pulse'&&num(a.duration,600,3000)&&finite(a.minOpacity,.65,1),'animation');}
 }
 function visit(k,stack=[]){check(stack.length<6&&!stack.includes(k),'class cycle/depth');for(const p of d.classes[k].extends||[])visit(p,[...stack,k]);}
 for(const k of Object.keys(d.classes))visit(k);
 for(const cid of Object.keys(d.components)){const p=planV2({design:d},cid);check(p.layers.length<=48,'expanded region limit');}
 return d;
}
export function validateDesign(d){return d?.schemaVersion===2?validateV2(d):validateV1(d);}
function planV2(envelope,cid,mode='light',activeStates=[]){
 const d=envelope.design,c=d.components[cid];check(c,'CID');
 const style={...defaults},layers={},chain=[],seen=new Set();let animation;
 function visit(k){if(seen.has(k))return;for(const p of d.classes[k].extends||[])visit(p);seen.add(k);chain.push(d.classes[k]);}
 for(const k of c.classIds)visit(k);
 const ownRegions=chain.map(()=>({}));
 function apply(v,i){if(!v)return;Object.assign(style,v.style||{});Object.assign(ownRegions[i],v.regions||{});}
 chain.forEach((item,i)=>{apply(item,i);if(item.animation)animation=item.animation;});
 chain.forEach((item,i)=>apply(item.modes?.[mode],i));
 for(const state of states)if(activeStates.includes(state))chain.forEach((item,i)=>apply(item.states?.[state],i));
 for(const name of regions)layers[name]=ownRegions.flatMap(r=>r[name]||[]);
 const nodes=c.tree.children.map(n=>n.type==='art'?{...n,uri:'data:image/png;base64,'+d.assets[n.asset]}:n.type==='slot'?{id:n.id,type:n.name}:n);
 const visual=regions.flatMap(region=>(layers[region]||[]).map(n=>({...n,region})));
 const count=n=>1+(n.children||[]).reduce((a,x)=>a+count(x),0);
 return {style,nodes,layers:visual,assets:d.assets,animation:activeStates.includes('disabled')?null:animation,nodeCount:1+nodes.length+visual.reduce((a,n)=>a+count(n),0)};
}
export function plan(envelope,cid='button.primary',mode='light',activeStates=[]){return envelope.design.schemaVersion===2?planV2(envelope,cid,mode,activeStates):planV1(envelope,cid);}

// Platform-neutral SVG instruction tree. Only compiler-created tags/attributes.
export function visualTree(p,width,height,prefix='bcs'){
 check(finite(width,1,2048)&&finite(height,1,1024)&&/^[a-z][a-z0-9-]{0,35}$/.test(prefix),'viewport');
 const defs=[],out=[];let sequence=0;
 const el=(tag,attrs={},children=[])=>({tag,attrs,children});
 const uid=()=>prefix+'-'+(++sequence);
 function shape(g,b){
  const [x,y,w,h]=b,c=Math.min(g.corner||0,w/2,h/2);
  const X=x+w,Y=y+h;
  if(g.type==='rect')return el('rect',{x,y,width:w,height:h,rx:c,ry:c});
  if(g.type==='ellipse')return el('ellipse',{cx:x+w/2,cy:y+h/2,rx:w/2,ry:h/2});
  const point=(a,b)=>[x+w*a/100,y+h*b/100].join(' ');
  let d;
  if(g.type==='notched')d='M '+[x+c,y,X-c,y,X-c,y+c,X,y+c,X,Y-c,X-c,Y-c,X-c,Y,x+c,Y,x+c,Y-c,x,Y-c,x,y+c,x+c,y+c].join(' ')+' Z';
  else if(g.type==='bevel')d='M '+[x+c,y,X-c,y,X,y+c,X,Y-c,X-c,Y,x+c,Y,x,Y-c,x,y+c].join(' ')+' Z';
  else if(g.type==='polygon')d='M '+g.points.map(a=>point(...a)).join(' L ')+' Z';
  else d=g.commands.map(([cmd,...v])=>cmd+' '+v.reduce((a,n,i)=>i%2?a.concat(point(v[i-1],n)):a,[]).join(' ')).join(' ');
  return el('path',{d});
 }
 function inset(b,n){let m=Math.max(0,Math.min(n,(b[2]-.1)/2,(b[3]-.1)/2));return [b[0]+m,b[1]+m,b[2]-2*m,b[3]-2*m];}
 function fill(v){
  if(typeof v==='string')return v;
  const id=uid(),stops=v.stops.map(s=>el('stop',{offset:s.at,stopColor:s.color}));
  if(v.type==='radial')defs.push(el('radialGradient',{id,cx:'50%',cy:'50%',r:'70%'},stops));
  else {const a=(v.angle??90)*Math.PI/180,dx=Math.cos(a)/2,dy=Math.sin(a)/2;defs.push(el('linearGradient',{id,x1:(.5-dx)*100+'%',y1:(.5-dy)*100+'%',x2:(.5+dx)*100+'%',y2:(.5+dy)*100+'%'},stops));}
  return 'url(#'+id+')';
 }
 function clip(g,b,nodes){
  const id=uid();defs.push(el('clipPath',{id},[shape(g,b)]));
  return el('g',{clipPath:'url(#'+id+')'},nodes);
 }
 const rect={type:'rect'};
 function assetSize(data){
  const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',b=[];for(let i=0;i<32;i+=4){let n=(abc.indexOf(data[i])<<18)|(abc.indexOf(data[i+1])<<12)|(abc.indexOf(data[i+2])<<6)|abc.indexOf(data[i+3]);b.push(n>>16&255,n>>8&255,n&255);}
  const int=i=>b[i]*16777216+b[i+1]*65536+b[i+2]*256+b[i+3];return [int(16),int(20)];
 }
 function image(uri,b,fit='stretch'){return el('image',{href:uri,x:b[0],y:b[1],width:b[2],height:b[3],preserveAspectRatio:fit==='stretch'?'none':fit==='contain'?'xMidYMid meet':'xMidYMid slice'});}
 function crop(uri,sw,sh,src,b){
  if(b[2]<=0||b[3]<=0||src[2]<=0||src[3]<=0)return null;
  const sx=b[2]/src[2],sy=b[3]/src[3];
  return clip(rect,b,[image(uri,[b[0]-src[0]*sx,b[1]-src[1]*sy,sw*sx,sh*sy])]);
 }
 function repeatCrop(uri,sw,sh,src,b,tileW,tileH){
  // Bound expansion at wide or pathological viewports. Increase repeat pitch if necessary.
  let nx=Math.max(1,Math.ceil(b[2]/tileW)),ny=Math.max(1,Math.ceil(b[3]/tileH));if(nx*ny>64){let f=Math.sqrt(nx*ny/64);tileW*=f;tileH*=f;nx=Math.min(64,Math.ceil(b[2]/tileW));ny=Math.max(1,Math.min(Math.floor(64/nx),Math.ceil(b[3]/tileH)));tileW=Math.max(tileW,b[2]/nx);tileH=Math.max(tileH,b[3]/ny);}
  const nodes=[];for(let iy=0;iy<ny;iy++)for(let ix=0;ix<nx;ix++){
   const x=ix*tileW,y=iy*tileH,w=Math.min(tileW,b[2]-x),h=Math.min(tileH,b[3]-y);
   if(w>0&&h>0)nodes.push(crop(uri,sw,sh,[src[0],src[1],src[2]*w/tileW,src[3]*h/tileH],[b[0]+x,b[1]+y,w,h]));
  }
  return nodes.filter(Boolean);
 }
 function nine(n,b,uri,sw,sh){
  const [t,r,bt,l]=n.slice;
  const srcX=[0,sw*l/100,sw*(1-r/100),sw],srcY=[0,sh*t/100,sh*(1-bt/100),sh];
  let k=Math.min(n.cornerScale,b[2]/(srcX[1]+sw-srcX[2]),b[3]/(srcY[1]+sh-srcY[2]));
  const dx=[b[0],b[0]+srcX[1]*k,b[0]+b[2]-(sw-srcX[2])*k,b[0]+b[2]],dy=[b[1],b[1]+srcY[1]*k,b[1]+b[3]-(sh-srcY[2])*k,b[1]+b[3]];
  let a=[];for(let y=0;y<3;y++)for(let x=0;x<3;x++){
   if(x===1&&y===1&&!n.center)continue;
   const s=[srcX[x],srcY[y],srcX[x+1]-srcX[x],srcY[y+1]-srcY[y]],dest=[dx[x],dy[y],dx[x+1]-dx[x],dy[y+1]-dy[y]];
   if(dest[2]<=.001||dest[3]<=.001)continue;
   if(n.edge==='repeat'&&(x===1||y===1))a.push(...repeatCrop(uri,sw,sh,s,dest,x===1?s[2]*k:dest[2],y===1?s[3]*k:dest[3]));
   else a.push(crop(uri,sw,sh,s,dest));
  }return a.filter(Boolean);
 }
 function node(n,b){
  if(n.box){const [x,y,w,h]=n.box;b=[b[0]+b[2]*x/100,b[1]+b[3]*y/100,b[2]*w/100,b[3]*h/100];}
  let a=[],attrs={opacity:n.opacity??1};
  if(n.transform){let t=n.transform,cx=b[0]+b[2]/2,cy=b[1]+b[3]/2;attrs.transform='translate('+((t.x||0)+cx)+' '+((t.y||0)+cy)+') rotate('+(t.rotate||0)+') scale('+(t.scale??1)+') translate('+(-cx)+' '+(-cy)+')';}
  if(n.type==='shape'){
   const base=shape(n.geometry,b);base.attrs.fill=fill(n.fill);
   const e=n.effect;if(e&&e.type!=='inner'){
    // Finite feather rings. Deterministic, bounded approximation across adapters.
    for(let i=e.size;i>=1;i--){const s=shape(n.geometry,e.type==='shadow'?[b[0],b[1]+e.size/2,b[2],b[3]]:b);Object.assign(s.attrs,{fill:'none',stroke:e.color,strokeWidth:i*2,opacity:e.opacity/e.size});a.push(s);}
   }
   a.push(base);
   if(e?.type==='inner')for(let i=e.size;i>=1;i--){const s=shape(n.geometry,inset(b,i/2));Object.assign(s.attrs,{fill:'none',stroke:e.color,strokeWidth:i,opacity:e.opacity/e.size});a.push(s);}
   for(const st of n.strokes||[]){const s=shape(n.geometry,inset(b,st.inset+st.width/2));Object.assign(s.attrs,{fill:'none',stroke:st.color,strokeWidth:st.width});if(st.dash)s.attrs.strokeDasharray=st.dash.join(' ');a.push(s);}
  }else if(n.type==='group'){a=n.children.map(c=>node(c,b));if(n.mask)a=[clip(n.mask,b,a)];}
  else {
   const data=p.assets[n.asset],uri='data:image/png;base64,'+data,[sw,sh]=assetSize(data);
   if(n.type==='image')a=[clip(rect,b,[image(uri,b,n.fit)])];
   else if(n.type==='pattern')a=repeatCrop(uri,sw,sh,[0,0,sw,sh],b,...n.tile);
   else a=nine(n,b,uri,sw,sh);
  }
  return el('g',attrs,a);
 }
 if(p.layers)for(const n of p.layers)out.push(node(n,[0,0,width,height]));
 return el('svg',{width,height,overflow:'hidden',viewBox:'0 0 '+width+' '+height},[el('defs',{},defs),...out]);
}

export function upgradeDesign(d){
 validateDesign(d);if(d.schemaVersion===2)return d;
 return {...d,schemaVersion:2,classes:Object.fromEntries(Object.entries(d.classes).map(([id,style])=>[id,{style}])),components:Object.fromEntries(Object.entries(d.components).map(([id,c])=>[id,{kind:c.kind,classIds:[c.classId],tree:c.tree}]))};
}
// Scoped import is a transaction on an in-memory design; caller performs revision CAS.
export function mergeDesign(current,incoming,scope='all'){
 if(scope==='all')return validateDesign(incoming);
 const base=upgradeDesign(current);
 check(incoming?.schemaVersion===2&&incoming.kind==='bloom-bcs-test'&&keys(incoming,['kind','schemaVersion','classes','components','assets'])&&obj(incoming.classes)&&obj(incoming.components)&&obj(incoming.assets),'scoped v2 package');
 const target=Object.keys(incoming.components);
 check(target.length>0&&target.every(cid=>scope==='button.*'?cid.startsWith('button.'):cid===scope),'scope mismatch');
 const classes={...base.classes},assets={...base.assets},components={...base.components};
 const matches=(a,b)=>canonical(a)===canonical(b);
 // Never modify an existing class used by an untouched component (including inheritance).
 const locked=new Set();function lock(k){if(locked.has(k))return;locked.add(k);for(const parent of base.classes[k].extends||[])lock(parent);}
 for(const [cid,c] of Object.entries(base.components))if(!target.includes(cid))for(const k of c.classIds)lock(k);
 for(const [k,v] of Object.entries(incoming.classes)){
  check(id(k),'class id');check(!locked.has(k)||matches(classes[k],v),'class collision: use a unique new class ID');classes[k]=v;
 }
 for(const [k,v] of Object.entries(incoming.assets)){
  check(/^[a-f0-9]{64}$/.test(k)&&(!Object.hasOwn(assets,k)||matches(assets[k],v)),'asset collision');assets[k]=v;
 }
 for(const [k,v] of Object.entries(incoming.components)){check(id(k)&&k.startsWith('button.'),'CID');components[k]=v;}
 return validateDesign({...base,classes,components,assets});
}

// Conservative color checks, not a pixel-level accessibility certification.
export function qualityReport(envelope,cid='button.primary'){
 const luminance=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
 const checks=[];
 for(const mode of ['light','dark'])for(const state of ['default','pressed','focus','selected','loading']){
  const p=plan(envelope,cid,mode,state==='default'?[]:[state]),colors=[p.style.background];
  for(const n of p.layers||[])if(n.region==='surface'&&n.type==='shape'){
   if(color(n.fill))colors.push(n.fill);else if(obj(n.fill))colors.push(...n.fill.stops.map(x=>x.color));
  }
  const contrast=Math.min(...colors.map(c=>ratio(c,p.style.foreground)));
  checks.push({mode,state,contrast:Math.round(contrast*100)/100,warning:contrast<4.5});
 }
 return {checks,needsPixelReview:true};
}

// V3 reuses the same strict decorative primitive parser, with bounded v3 aggregate limits.
export function validateVisualRegions(regions,assets,budget){check(budget&&Number.isInteger(budget.nodes)&&Number.isInteger(budget.tiles)&&budget.maxNodes===4096&&budget.maxTiles===4096,'v3 visual budget');checkRegions(regions,{assets},budget,new Set());}
