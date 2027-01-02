import {supportsSlotTypography} from './appearance-projection.mjs';
import {prepareGlass,resolveGlass} from './glass.mjs';
import {prepareDecorations} from './decorations.mjs';
// BIC F01 isolated reference: canonical BCS compiler/host injected only by trusted caller.
// No auth, storage, network, dynamic theme input or runtime registration in this module.
export const IDS=Object.freeze(['rose','garden','heritage','midnight']);
export const F01_CIDS=Object.freeze(['app.background','card.standard','button.primary','button.secondary','button.ghost','button.icon','button.back','input.outlined','input.android.otp','text.heading','text.body','status.loading','status.toast']);
const modes=['light','dark'];
const PIN='14baa4730c8fed96c23190d2bdbc153dbc343f4e44117cd8df17d21a1ed6194d';
const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const token=(type,name)=>({token:type+'.'+name});
const lum=c=>{const a=c.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2];};
export function contrast(a,b){if(!color(a)||!color(b))return 0;return (Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);}
const need=(ok,msg)=>{if(!ok)throw Error('F01 '+msg);};
function layout(entry){
 return {id:'root',type:'column',gap:8,align:'stretch',children:entry.slots.map(s=>({id:'slot-'+s.name.toLowerCase(),type:'slot',name:s.name}))};
}
export function makeTemplate(registry,getBloomColors,id){
 need(IDS.includes(id)&&registry.REGISTRY_SHA===PIN&&registry.REGISTRY.length===65,'registry/ID');
 const pairs={};
 for(const m of modes){
  const p=getBloomColors(id,m);
  pairs[m]={page:p.background,surface:p.surface,text:p.primaryText,primary:p.primary,onprimary:p.onPrimary,focus:p.focusBorder,error:p.destructive};
 }
 const colorTable=Object.fromEntries(Object.keys(pairs.light).map(k=>[k,{light:pairs.light[k],dark:pairs.dark[k]}]));
 const c=k=>token('color',k),n=k=>token('number',k);
 const classes={},components={};
 for(const e of registry.REGISTRY){
  // Non-F01 entries satisfy existing complete-registry rule only, not admitted runtime coverage.
  let style={},states={};
  if(F01_CIDS.includes(e.cid)){
   const page=e.cid==='app.background',primary=e.cid==='button.primary',interactive=e.states.includes('pressed');
   style={background:c(page?'page':primary?'primary':'surface'),foreground:c(primary?'onprimary':'text'),border:c('focus'),radius:n('radius'),padding:n('padding'),gap:n('gap'),fontSize:n(e.cid==='text.heading'?'heading':'body')};
   if(interactive)style.minHeight=48;
   if(e.host==='TextInput'||e.host==='OTPInput')Object.assign(style,{placeholderColor:c('text'),caretColor:c('text')});
   if(e.states.includes('focus')){style.focusColor=c('focus');states.focus={style:{border:c('focus')}};}
   if(e.states.includes('error')){style.errorColor=c('error');states.error={style:{border:c('error')}};}
  }
  classes[e.cid.toLowerCase()]={style,...(Object.keys(states).length?{states}:{})};
  components[e.cid]={classIds:[e.cid.toLowerCase()],layout:layout(e)};
 }
 return {kind:'bloom-bcs-test',schemaVersion:3,registryVersion:registry.REGISTRY_VERSION,registrySha256:PIN,theme:{id,name:id+' baseline (not final design)'},tokens:{color:colorTable,number:{radius:16,padding:12,gap:8,body:16,heading:24}},classes,components,assets:{}};
}
function combinations(states){
 return states.filter(s=>s!=='default').reduce((sets,s)=>sets.concat(sets.map(v=>[...v,s])),[[]]);
}
// Advisory only: a base color is not proof of contrast over layered pixels.
export function surfaceDiagnostics(style,layers=[]){
 const warnings=[];
 const background=style.background;
 if(!color(background)||layers.length)warnings.push(Object.freeze({code:'COMPOSITE_CONTRAST_UNMEASURED'}));
 else for(const [key,minimum] of [['foreground',4.5],['placeholderColor',4.5],['iconColor',3],['indicatorColor',3],['caretColor',3]]){
  if(style[key]&&contrast(style[key],background)<minimum)warnings.push(Object.freeze({code:'LOW_BASE_CONTRAST',key,ratio:contrast(style[key],background),minimum}));
 }
 return Object.freeze(warnings);
}
export function validateLocalBundle(compiler,design,id,assetBytes={}){
 // Only trusted bundled files pass to this boundary, never remote package/user text.
 need(IDS.includes(id)&&design?.theme?.id===id,'bundle identity');
 const prepared=compiler.prepareTheme(design);
 const metas=Object.values(prepared.design.assets);
 need(metas.length<=8&&metas.reduce((n,a)=>n+a.byteLength,0)<=2097152&&
  metas.reduce((n,a)=>n+a.width*a.height,0)<=8388608&&!Object.keys(prepared.design.variants??{}).length,'local background asset/variant budget');
 const used=new Set(),classConsumers=new Map();
 function register(name,cid){
  if(!classConsumers.has(name))classConsumers.set(name,new Set());
  if(classConsumers.get(name).has(cid))return;
  classConsumers.get(name).add(cid);
  for(const parent of prepared.design.classes[name].extends??[])register(parent,cid);
 }
 for(const [cid,component] of Object.entries(prepared.design.components))
  for(const name of component.classIds)register(name,cid);
 for(const [name,cl] of Object.entries(prepared.design.classes)){
  need(!cl.animation,'motion stays native');
  for(const v of [cl,...Object.values(cl.modes??{}),...Object.values(cl.states??{})]){
   for(const [region,layers] of Object.entries(v.regions??{})){
    if(!layers.length)continue;
    const consumers=classConsumers.get(name);
    need(consumers?.size&&[...consumers].every(cid=>F01_CIDS.includes(cid)&&cid!=='input.android.otp'&&['background','surface'].includes(region)&&prepared.registry[cid].regions.includes(region))&&layers.length<=8,'unsupported background host/region');
    for(const n of layers){
     need(!n.transform&&!n.effect&&!n.strokes&&
      (n.type==='image'||(n.type==='shape'&&n.geometry.type==='rect'&&(color(n.fill)||typeof n.fill==='object'))),'unsupported background layer');
     // All admitted canonical background/surface hosts share the same verified asset pipeline.
    }
   }
  }
 }
 for(const cid of F01_CIDS){
  const e=prepared.registry[cid];need(e,'missing CID '+cid);
  for(const m of modes)for(const states of combinations(e.states)){
   const p=prepared.compile(cid,m,states),s=p.style;
   need(p.layers.length<=8&&new Set(p.layers.map(n=>n.id)).size===p.layers.length,'compiled background layer budget/identity');
   for(const n of p.layers)if(n.type==='image')used.add(n.asset);
   // Canonical none is transparent; visual contrast is Owner-reviewed.
   need((color(s.background)||s.background==='none')&&color(s.foreground),'surface color '+cid);
   // Starter hosts use stable native slot order, not a dynamic theme layout.
   // Reject authoring features the F01 host cannot yet project rather than silently ignore.
   const l=p.layout;
   need(l?.id==='root'&&l.type==='column'&&l.gap===8&&l.align==='stretch'&&
    (!l.sizing||l.sizing==='legacy')&&l.children?.length===e.slots.length&&
    l.children.every((n,i)=>n.type==='slot'&&n.name===e.slots[i].name&&n.id==='slot-'+n.name.toLowerCase()&&(!n.sizing||n.sizing==='legacy')),
    'unsupported F01 host layout '+cid);
   need(supportsSlotTypography(cid,p.slotStyles),'unsupported F01 slot style '+cid);
   need(s.opacity===1&&s.scale===1,'protected content opacity/scale '+cid);
   if(e.states.includes('pressed'))need(s.minHeight>=48,'hit size '+cid);
   if(s.focusColor)need((s.background==='none'||contrast(s.focusColor,s.background)>=3||contrast(s.focusColor,s.foreground)>=3),'focus contrast '+cid);
  }
 }
 need(used.size===Object.keys(prepared.design.assets).length,'unused scenic asset');
 return compiler.stageRender(prepared,assetBytes);
}
export function createLocalSession({compiler,registry,host,slots,bundles,assets={},decorations={},glass={},selection,systemMode,phase}){
 // Known signed-out presentation only. Unknown/loading/authenticated phases cannot use this.
 if(phase!=='signed-out')return null;
 need(registry.REGISTRY_SHA===PIN,'registry pin');
 const requested=IDS.includes(selection?.palette)?selection.palette:'rose';
 const mode=selection?.mode==='system'?(systemMode==='dark'?'dark':'light'):modes.includes(selection?.mode)?selection.mode:'light';
 let id=requested,stage,decorationPlan,glassPlan;
 function prepare(id){
  const candidate=validateLocalBundle(compiler,bundles[id],id,assets[id]??{});
  const projected=prepareDecorations(compiler,registry,F01_CIDS,decorations[id]);
  const effects=prepareGlass(registry,F01_CIDS,glass[id]);
  stage=candidate;decorationPlan=projected;glassPlan=effects;
 }
 try{prepare(id);}
 catch{if(id==='rose')return null;id='rose';try{prepare(id);}catch{return null;}}
 // Session snapshot: later changes to caller selection/bundles cannot change current plan.
 function nativePlanForHost(cid,hostFamily,states=[]){
  need(F01_CIDS.includes(cid),'CID outside F01 closure');
  const e=stage.prepared.registry[cid];
  need(e.host===hostFamily,'native host mismatch');
  return host.nativePlan(stage,cid,hostFamily,mode,states);
 }
 function attachBackground(cid,hostFamily,states,hostElement,paintElement){
  if(!nativePlanForHost(cid,hostFamily,states).layers.length)return null;
  return host.mountBCSNativePaint({host:hostElement,paint:paintElement,stage,cid,hostFamily,mode,getStates:()=>states});
 }
 return Object.freeze({id,mode,source:'bundled-public-default',hasGlass:Object.keys(glassPlan).length>0,nativePlanForHost,attachBackground,attachScenic(hostElement,paintElement){
  return attachBackground('app.background','AppSurface',[],hostElement,paintElement);
 },plan(cid,hostFamily,states=[],provided={}){
  const native=nativePlanForHost(cid,hostFamily,states);
  const e=stage.prepared.registry[cid];
  const present=name=>Object.hasOwn(provided,name)&&provided[name]!=null&&typeof provided[name]!=='boolean';
  for(const s of e.slots)need(!s.required||present(s.name),'missing native slot '+s.name);
  if(e.host==='IconButton')need(typeof provided.accessibleLabel==='string'&&provided.accessibleLabel.trim(),'accessible label');
  // Host extras stay native; theme may not position or bind them.
  const registered=Object.fromEntries(e.slots.filter(s=>present(s.name)).map(s=>[s.name,provided[s.name]]));
  const projected=slots.projectNativeSlots(native.layout,registered);
  const effect=resolveGlass(registry,glassPlan,cid,mode,states);
  return {native,projected,glass:effect,diagnostics:surfaceDiagnostics(native.style,effect?[...native.layers,effect]:native.layers),decorations:decorationPlan[cid]?.[mode]??Object.freeze({}),protectedExtras:Object.keys(provided).filter(name=>!Object.hasOwn(registered,name)),artwork:native.layers.length?'SCENIC_BACKGROUND':'SUPPRESSED_UNMEASURED'};
 }});
}
