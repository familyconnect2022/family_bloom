// V3 Full Theme: trusted registry, immutable compile, no IO or executable theme content.
import {canonical,sha256,sha256Bytes,visualTree,validateVisualRegions} from './bcs-core.mjs';
import {BASE_CIDS,REGISTRY_VERSION,REGISTRY_SHA,STATE_ORDER,REGIONS,STYLE_KEYS,resolveRegistry,styleKeysFor} from './bcs-registry-v3.mjs';
export const V3_LIMITS=Object.freeze({designBytes:524288,assets:128,assetBytes:524288,totalAssetBytes:8388608,classes:128,tokens:128,layoutNodes:32,layoutDepth:6,inheritanceDepth:8,visualNodes:4096,compiledNodes:256,instructions:2048});
const fail=(path,msg)=>{throw Error('BCS3 '+path+': '+msg)};
const check=(ok,path,msg)=>{if(!ok)fail(path,msg)};
const obj=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const own=(x,k)=>Object.hasOwn(x,k);
const id=v=>typeof v==='string'&&/^[a-z][a-z0-9.-]{0,63}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const finite=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const integer=(v,a,b)=>Number.isInteger(v)&&finite(v,a,b);
const array=(v,a,b)=>Array.isArray(v)&&v.length>=a&&v.length<=b;
const exact=(o,r,e=[])=>obj(o)&&r.every(k=>own(o,k))&&Object.keys(o).every(k=>r.includes(k)||e.includes(k));
const modes=['light','dark'];
function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
function sizeUTF8(v){let n=0;for(const c of v){let x=c.codePointAt(0);n+=x<128?1:x<2048?2:x<65536?3:4;}return n;}
// Bounded raw JSON parser: duplicate keys, dangerous property names and malformed values rejected before semantic validation.
export function parseV3JSON(raw,maxBytes=V3_LIMITS.designBytes){
 check(Number.isSafeInteger(maxBytes)&&maxBytes>=1&&maxBytes<=1048576&&typeof raw==='string'&&sizeUTF8(raw)<=maxBytes,'json','byte limit');
 let i=0;const ws=()=>{while(i<raw.length&&/[\t\n\r ]/.test(raw[i]))i++;};
 const str=()=>{const start=i++;while(i<raw.length){const c=raw[i++];if(c==='\\'){i++;continue;}if(c==='"'){let v;try{v=JSON.parse(raw.slice(start,i));}catch{fail('json','invalid string');}return v;}}fail('json','unterminated string');};
 function walk(depth){check(depth<=24,'json','depth limit');ws();let c=raw[i];
  if(c==='{'){i++;ws();const seen=new Set();if(raw[i]==='}'){i++;return;}while(true){ws();check(raw[i]==='"','json','object key');const k=str();check(!seen.has(k)&&!['__proto__','prototype','constructor'].includes(k),'json','duplicate or unsafe key '+k);seen.add(k);ws();check(raw[i++]===':','json','colon');walk(depth+1);ws();const end=raw[i++];if(end==='}')return;check(end===',','json','object delimiter');}}
  if(c==='['){i++;ws();if(raw[i]===']'){i++;return;}while(true){walk(depth+1);ws();const end=raw[i++];if(end===']')return;check(end===',','json','array delimiter');}}
  if(c==='"'){str();return;}
  const m=/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(raw.slice(i));check(m,'json','value');i+=m[0].length;
 }
 walk(0);ws();check(i===raw.length,'json','trailing data');return JSON.parse(raw);
}
function boundedJSON(v){let count=0;const seen=new Set();function visit(x,depth){check(depth<=24&&++count<=100000,'design','object budget');if(x===null||typeof x==='boolean'||typeof x==='string')return; if(typeof x==='number'){check(Number.isFinite(x),'design','non-finite');return;}
 check((obj(x)||Array.isArray(x))&&!seen.has(x),'design','non-JSON or cyclic');seen.add(x);for(const [k,y] of Object.entries(x)){check(!['__proto__','constructor','prototype'].includes(k),'design','unsafe key');visit(y,depth+1);}seen.delete(x);}
 visit(v,0);check(sizeUTF8(JSON.stringify(v))<=V3_LIMITS.designBytes,'design','byte limit');
}
const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
function tokenTables(t){
 check(exact(t,['color','number'],['choice'])&&obj(t.color)&&obj(t.number)&&(t.choice===undefined||obj(t.choice)),'tokens','typed tables');
 let count=0;for(const [type,table] of Object.entries(t))for(const [key,v] of Object.entries(table)){
  check(id(key)&&++count<=V3_LIMITS.tokens,'tokens.'+key,'identity/limit');
  const valid=x=>type==='color'?color(x):type==='number'?finite(x,0,420):typeof x==='string'&&['400','500','600','700','800'].includes(x);
  check(valid(v)||exact(v,modes)&&modes.every(m=>valid(v[m])),'tokens.'+key,'type or missing mode');
 }
}
// Visual ownership opt-in: a transparent native paint lets artwork define the
// silhouette while retaining native layout, hit targets and reserved border geometry.
// Only literal 'none' for background/border; token colors and text stay RGB.
export const NATIVE_PAINT_KEYS=Object.freeze(['background','border']);
function styleValue(v,spec,tokens,mode,path,key){
 if(v==='none'&&NATIVE_PAINT_KEYS.includes(key))return v;
 const [type,...args]=spec;
 if(obj(v)){check(type!=='role',path,'fontRole requires a literal');check(exact(v,['token'])&&typeof v.token==='string','style.'+path,'token');const [kind,...parts]=v.token.split('.'),key=parts.join('.');
  check(kind===type&&own(tokens,kind)&&own(tokens[kind],key),path,'unknown or mismatched token');v=tokens[kind][key];if(obj(v))v=v[mode];
 }
 check(type==='color'?color(v):type==='number'?finite(v,args[0],args[1]):args.includes(v),path,'style value');return v;
}
function validateStyle(s,tokens,path){check(obj(s),path,'style');for(const [k,v] of Object.entries(s)){check(own(STYLE_KEYS,k),path+'.'+k,'unsupported style');for(const m of modes)styleValue(v,STYLE_KEYS[k],tokens,m,path+'.'+k,k);}}
function assetsMeta(assets){check(obj(assets)&&Object.keys(assets).length<=V3_LIMITS.assets,'assets','count');let sum=0;for(const [k,a] of Object.entries(assets)){
 check(hash(k)&&exact(a,['mime','byteLength','width','height'])&&a.mime==='image/png'&&integer(a.byteLength,33,V3_LIMITS.assetBytes)&&integer(a.width,1,2048)&&integer(a.height,1,2048)&&a.width*a.height<=4194304,'assets.'+k,'metadata');sum+=a.byteLength;
 }check(sum<=V3_LIMITS.totalAssetBytes,'assets','aggregate bytes');}
function classChain(classes,ids){
 const done=new Map(),active=new Set(),out=[];function visit(k,depth){check(depth<=V3_LIMITS.inheritanceDepth,'classes.'+k,'inheritance depth');check(own(classes,k)&&!active.has(k),'classes.'+k,'unknown parent or cycle');if(done.has(k)){check(depth+done.get(k)-1<=V3_LIMITS.inheritanceDepth,'classes.'+k,'inheritance depth');return done.get(k);}active.add(k);let height=1;for(const p of classes[k].extends||[])height=Math.max(height,1+visit(p,depth+1));active.delete(k);done.set(k,height);out.push(k);return height;}
 for(const k of ids)visit(k,1);return out;
}
function visualCost(n){if(n.type==='shape')return 2+(typeof n.fill==='string'?0:6)+(n.strokes?.length||0)+(n.effect?.size||0);if(n.type==='group')return 1+(n.mask?3:0)+n.children.reduce((a,x)=>a+visualCost(x),0);if(n.type==='pattern')return 1+64*4;if(n.type==='nine-slice')return 1+(n.edge==='repeat'?324:9)*4;return 5;}
const visualNodes=n=>1+(n.children||[]).reduce((a,x)=>a+visualNodes(x),0);
// CP05: bounded native text slots only; semantic role, never arbitrary CSS or font URLs.
export const SLOT_STYLE_NAMES=Object.freeze(['title','subtitle','body','label','input','helper','error','author','time']);
export const SLOT_STYLE_KEYS=freeze({fontSize:STYLE_KEYS.fontSize,fontWeight:STYLE_KEYS.fontWeight,fontRole:STYLE_KEYS.fontRole});
function validateSlotStyles(value,tokens,path){
 check(obj(value)&&Object.keys(value).length>0,path,'slotStyles map');
 for(const [slot,style] of Object.entries(value)){
  check(SLOT_STYLE_NAMES.includes(slot)&&obj(style)&&Object.keys(style).length>0,path,'unsupported slot style target');
  for(const [key,x] of Object.entries(style)){
   check(own(SLOT_STYLE_KEYS,key),path,'unsupported slot style key '+key);
   for(const m of modes)styleValue(x,SLOT_STYLE_KEYS[key],tokens,m,path+'.'+slot+'.'+key,key);
  }
 }
}
export const ROW_SIZING=Object.freeze(['legacy','hug','fill']);
function layoutCheck(layout,entry,path){let n=0;const ids=new Set(),slots=new Set();function visit(x,depth,parentType){check(depth<=V3_LIMITS.layoutDepth&&++n<=V3_LIMITS.layoutNodes&&obj(x)&&id(x.id)&&!ids.has(x.id),path,'layout budget or ID');ids.add(x.id);
 check(!own(x,'sizing')||(parentType==='row'&&ROW_SIZING.includes(x.sizing)),path,'sizing requires direct row child and legacy/hug/fill');
 if(x.type==='slot'){check(exact(x,['id','type','name'],['sizing'])&&entry.slots.some(s=>s.name===x.name)&&!slots.has(x.name),path,'unknown or duplicate slot');slots.add(x.name);return;}
 check(exact(x,['id','type','children'],['gap','align','sizing'])&&['row','column','stack'].includes(x.type)&&array(x.children,1,32)&&(x.gap===undefined||finite(x.gap,0,32))&&(x.align===undefined||['start','center','end','stretch'].includes(x.align)),path,'layout primitive');
 // Stack cannot contain multiple native slots that would overlap. Layout may wrap one, never hide or occlude.
 if(x.type==='stack')check(x.children.length===1,path,'stack must contain one native subtree');
 for(const c of x.children)visit(c,depth+1,x.type);}
 visit(layout,1);for(const s of entry.slots)check(!s.required||slots.has(s.name),path,'required slot '+s.name);return slots;}
function variantsOf(c){return [c,...Object.values(c.modes||{}),...Object.values(c.states||{})];}
function checkClass(c,d,path,budget){
 check(exact(c,[],['extends','style','regions','modes','states','animation','slotStyles']),path,'class keys');
 if(c.extends!==undefined)check(array(c.extends,1,4)&&c.extends.every(id)&&new Set(c.extends).size===c.extends.length,path,'parents');
 for(const [field,allowed] of [['modes',modes],['states',STATE_ORDER]])if(c[field]!==undefined){check(obj(c[field])&&Object.keys(c[field]).every(k=>allowed.includes(k)),path+'.'+field,'variant');for(const v of Object.values(c[field]))check(exact(v,[],['style','regions','slotStyles']),path+'.'+field,'variant keys');}
 for(const v of variantsOf(c)){if(v.style!==undefined)validateStyle(v.style,d.tokens,path);if(v.slotStyles!==undefined)validateSlotStyles(v.slotStyles,d.tokens,path+'.slotStyles');if(v.regions!==undefined)validateVisualRegions(v.regions,d.assets,budget);}
 if(c.animation!==undefined)check(exact(c.animation,['type','duration','minOpacity'])&&c.animation.type==='pulse'&&integer(c.animation.duration,500,10000)&&finite(c.animation.minOpacity,.5,1),path,'animation');
}
function validateComponent(d,cid,entry,c,chains){
 const path='components.'+cid;check(exact(c,['classIds','layout'])&&array(c.classIds,1,6)&&c.classIds.every(id)&&new Set(c.classIds).size===c.classIds.length,path,'component');
 const presentSlots=layoutCheck(c.layout,entry,path+'.layout');const chain=classChain(d.classes,c.classIds);chains[cid]=chain;
 let nodes=0,cost=2,layers=0;const allowed=styleKeysFor(entry);
 for(const name of chain){const cl=d.classes[name];check(Object.keys(cl.states||{}).every(s=>entry.states.includes(s)),path,'inapplicable class state '+name);
  const all=variantsOf(cl);for(const v of all){check(Object.keys(v.slotStyles||{}).every(s=>presentSlots.has(s)),path,'slotStyles requires a present native slot '+name);check(Object.keys(v.style||{}).every(k=>allowed.includes(k)),path,'inapplicable style '+name);if(entry.states.includes('pressed')&&v.style?.minHeight!==undefined)for(const m of modes)check(styleValue(v.style.minHeight,STYLE_KEYS.minHeight,d.tokens,m,path)>=48,path,'interactive minimum height');check(Object.keys(v.regions||{}).every(k=>entry.regions.includes(k)),path,'inapplicable region '+name);}
  for(const r of entry.regions){const sets=all.map(v=>v.regions?.[r]||[]);nodes+=Math.max(...sets.map(a=>a.reduce((t,n)=>t+visualNodes(n),0)));cost+=Math.max(...sets.map(a=>a.reduce((t,n)=>t+visualCost(n),0)));layers+=Math.max(...sets.map(a=>a.length));}
 }
 check(nodes<=V3_LIMITS.compiledNodes&&cost<=V3_LIMITS.instructions&&layers<=48,path,'expanded visual budget');
}
export function prepareTheme(input){
 boundedJSON(input);const d=JSON.parse(JSON.stringify(input));check(exact(d,['kind','schemaVersion','registryVersion','registrySha256','theme','tokens','classes','components','assets'],['variants'])&&d.kind==='bloom-bcs-test'&&d.schemaVersion===3&&d.registryVersion===REGISTRY_VERSION&&d.registrySha256===REGISTRY_SHA,'design','schema or registry');
 check(exact(d.theme,['id','name'])&&id(d.theme.id)&&typeof d.theme.name==='string'&&d.theme.name.trim().length>0&&d.theme.name.length<=100,'theme','metadata');
 check(d.variants===undefined||obj(d.variants),'variants','map');const registry=resolveRegistry(d.variants||{});tokenTables(d.tokens);assetsMeta(d.assets);check(obj(d.classes)&&Object.keys(d.classes).length>=1&&Object.keys(d.classes).length<=V3_LIMITS.classes,'classes','limit');
 check(obj(d.components)&&Object.keys(d.components).length===Object.keys(registry).length&&Object.keys(registry).every(k=>own(d.components,k)),'components','complete registry required');
 let budget={nodes:0,tiles:0,maxNodes:4096,maxTiles:4096};for(const [k,c] of Object.entries(d.classes)){check(id(k),'classes','ID');checkClass(c,d,'classes.'+k,budget);}for(const k of Object.keys(d.classes))classChain(d.classes,[k]);
 const chains={};for(const [cid,c] of Object.entries(d.components))validateComponent(d,cid,registry[cid],c,chains);
 const digest=sha256(canonical(d));freeze(d);freeze(chains);
 const defaults={background:'#FFFFFF',foreground:'#17251F',border:'#84978B',radius:8,padding:12,gap:8,opacity:1,scale:1,fontSize:16,fontWeight:'400'};
 function compile(cid,mode='light',active=[]){
  check(own(registry,cid)&&modes.includes(mode)&&Array.isArray(active)&&active.every(x=>x==='default'||registry[cid].states.includes(x)),'compile','CID/mode/state');
  const entry=registry[cid],style={...defaults},slotStyles={},layers=[],regions=chains[cid].map(()=>({}));let animation;
  if(entry.states.includes('pressed')||entry.states.includes('focus'))style.minHeight=48;
  function apply(v,i){if(!v)return;const props=v.style||{};if(own(props,'padding')){style.padding=styleValue(props.padding,STYLE_KEYS.padding,d.tokens,mode,'padding','padding');for(const side of ['Top','Right','Bottom','Left'])delete style['padding'+side];}for(const [k,x] of Object.entries(props))if(k!=='padding')style[k]=styleValue(x,STYLE_KEYS[k],d.tokens,mode,k,k);for(const [slot,keys] of Object.entries(v.slotStyles||{}))for(const [key,x] of Object.entries(keys))(slotStyles[slot]??={})[key]=styleValue(x,SLOT_STYLE_KEYS[key],d.tokens,mode,slot+'.'+key,key);Object.assign(regions[i],v.regions||{});}
  for(const [i,k] of chains[cid].entries()){const cl=d.classes[k];apply(cl,i);if(cl.animation)animation=cl.animation;}
  for(const [i,k] of chains[cid].entries())apply(d.classes[k].modes?.[mode],i);
  for(const state of STATE_ORDER)if(active.includes(state))for(const [i,k] of chains[cid].entries())apply(d.classes[k].states?.[state],i);
  for(const r of REGIONS)for(const rs of regions)for(const n of rs[r]||[])layers.push({...n,region:r});
  return freeze({cid,host:entry.host,style,...(Object.keys(slotStyles).length?{slotStyles}:{}),layout:d.components[cid].layout,layers,animation:active.includes('disabled')?null:animation??null});
 }
 return Object.freeze({design:d,registry,digest,compile});
}
// Verifies raw asset hash and PNG header against the metadata; full decode remains a server/adapter gate.
export function verifyAssetBytes(meta,digest,bytes){
 check(bytes instanceof Uint8Array&&bytes.length>=33&&bytes.length<=V3_LIMITS.assetBytes&&bytes.length===meta.byteLength&&sha256Bytes(bytes)===digest,'asset','byte hash');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 check(bytes.slice(0,16).join(',')==='137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82'&&v.getUint32(16)===meta.width&&v.getUint32(20)===meta.height&&bytes.slice(24,29).join(',')==='8,6,0,0,0','asset','PNG header');return true;
}
const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function encodeAsset(bytes){let out=[];for(let i=0;i<bytes.length;i+=3){let n=(bytes[i]<<16)|((bytes[i+1]||0)<<8)|(bytes[i+2]||0);out.push(abc[n>>18],abc[(n>>12)&63],i+1<bytes.length?abc[(n>>6)&63]:'=',i+2<bytes.length?abc[n&63]:'=');}return out.join('');}
export function stageRender(prepared,assetBytes){
 check(obj(assetBytes)&&Object.keys(assetBytes).length===Object.keys(prepared.design.assets).length,'assets','complete stage');
 const encoded={};for(const [k,v] of Object.entries(prepared.design.assets)){check(own(assetBytes,k),'asset.'+k,'missing');verifyAssetBytes(v,k,assetBytes[k]);encoded[k]=encodeAsset(assetBytes[k]);}
 return Object.freeze({prepared,render(cid,mode,active,width,height,prefix){const p=prepared.compile(cid,mode,active);const tree=visualTree({...p,assets:encoded},width,height,prefix);let count=0;function visit(n){count++;for(const c of n.children)visit(c);}visit(tree);check(count<=V3_LIMITS.instructions,'render','instruction budget');return {plan:p,tree};}});
}
export function sealV3(design,revision){check(integer(revision,0,Number.MAX_SAFE_INTEGER),'revision','invalid');const p=prepareTheme(design);return Object.freeze({revision,sha256:p.digest,design:p.design});}
export function acceptV3(current,next){check(exact(next,['revision','sha256','design']),'envelope','shape');const v=sealV3(next.design,next.revision);check(v.sha256===next.sha256,'envelope','checksum');if(current){check(v.revision>=current.revision,'revision','stale');if(v.revision===current.revision){check(v.sha256===current.sha256,'revision','conflict');return current;}}return v;}

// Scope changes are not blind patches: revalidate the complete snapshot and reject changes to
// dependencies reachable from an untouched component. No live storage or side effects here.
export function mergeScopedV3(current,incoming,scope){
 const old=prepareTheme(current).design;boundedJSON(incoming);
 if(scope==='all')return prepareTheme(incoming).design;
 check(exact(incoming,['kind','schemaVersion','registryVersion','registrySha256','theme','tokens','classes','components','assets'],['variants'])&&incoming.kind===old.kind&&incoming.schemaVersion===3&&incoming.registryVersion===REGISTRY_VERSION&&incoming.registrySha256===REGISTRY_SHA,'scope','package contract');
 check(canonical(incoming.theme)===canonical(old.theme),'scope','theme identity');tokenTables(incoming.tokens);assetsMeta(incoming.assets);
 check(obj(incoming.classes)&&obj(incoming.components),'scope','maps');
 const variants={...(old.variants||{})};for(const [k,v] of Object.entries(incoming.variants||{})){check(!own(variants,k)||variants[k]===v,'variants.'+k,'immutable capability');check(own(incoming.components,k),'variants.'+k,'outside target');variants[k]=v;}
 const registry=resolveRegistry(variants),target=Object.keys(incoming.components);
 const expected=scope.startsWith('group:')?Object.values(registry).filter(e=>e.group===scope.slice(6)).map(e=>e.cid):[scope];
 check(expected.length>0&&target.length===expected.length&&target.every(k=>expected.includes(k)&&own(registry,k)),'scope','CID set mismatch');
 const touched=new Set(target),lockedClasses=new Set(),lockedTokens=new Set();
 function lock(k){if(lockedClasses.has(k))return;lockedClasses.add(k);const cl=old.classes[k];for(const v of variantsOf(cl))for(const x of [...Object.values(v.style||{}),...Object.values(v.slotStyles||{}).flatMap(s=>Object.values(s))])if(obj(x)&&x.token)lockedTokens.add(x.token);for(const parent of cl.extends||[])lock(parent);}
 for(const [cid,c] of Object.entries(old.components))if(!touched.has(cid))for(const k of c.classIds)lock(k);
 const classes={...old.classes};for(const [k,v] of Object.entries(incoming.classes)){check(!lockedClasses.has(k)||canonical(v)===canonical(classes[k]),'classes.'+k,'shared class used outside scope');classes[k]=v;}
 const tokens=Object.fromEntries(Object.entries(old.tokens).map(([k,v])=>[k,{...v}]));
 for(const [kind,table] of Object.entries(incoming.tokens))for(const [k,v] of Object.entries(table)){const t=tokens[kind]??(tokens[kind]={});check(!lockedTokens.has(kind+'.'+k)||canonical(v)===canonical(t[k]),'tokens.'+k,'shared token used outside scope');t[k]=v;}
 const assets={...old.assets};for(const [k,v] of Object.entries(incoming.assets)){check(!own(assets,k)||canonical(v)===canonical(assets[k]),'assets.'+k,'immutable metadata');assets[k]=v;}
 return prepareTheme({...old,variants,tokens,classes,assets,components:{...old.components,...incoming.components}}).design;
}
