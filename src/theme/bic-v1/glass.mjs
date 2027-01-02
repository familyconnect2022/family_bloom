// Bounded BIC surface capability; canonical CID/state registry remains authoritative.
const HOSTS=new Set(['Card','Button','IconButton','TextInput','Loading','Toast']);
const MODES=['light','dark'];
const empty=Object.freeze({});
const object=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const exact=(v,required,optional=[])=>object(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const need=(ok,msg)=>{if(!ok)throw Error('F01 glass '+msg);};
function effect(v){
 if(v===null)return null;
 need(exact(v,['blur','tint','opacity','fallback'])&&Number.isInteger(v.blur)&&v.blur>=0&&v.blur<=16&&
  color(v.tint)&&typeof v.opacity==='number'&&Number.isFinite(v.opacity)&&v.opacity>=0&&v.opacity<=1&&color(v.fallback),'effect');
 return Object.freeze({...v});
}
export function prepareGlass(registry,admittedCids,pkg){
 if(pkg===undefined)return empty;
 need(exact(pkg,['version','components'])&&pkg.version===1&&object(pkg.components),'package shape/version');
 const plan={};
 for(const [cid,entry] of Object.entries(pkg.components)){
  const registered=registry.BY_CID[cid];
  need(admittedCids.includes(cid)&&HOSTS.has(registered?.host),'unadmitted CID '+cid);
  need(exact(entry,MODES),'both modes required');
  const modes={};
  for(const mode of MODES){
   const v=entry[mode];
   need(exact(v,['default'],['states'])&&(v.states===undefined||object(v.states)),'mode shape');
   const states={};
   for(const [state,override] of Object.entries(v.states??{})){
    need(state!=='default'&&registered.states.includes(state)&&registry.STATE_ORDER.includes(state),'unsupported state '+state);
    states[state]=effect(override);
   }
   modes[mode]=Object.freeze({default:effect(v.default),states:Object.freeze(states)});
  }
  plan[cid]=Object.freeze(modes);
 }
 return Object.freeze(plan);
}
export function resolveGlass(registry,plan,cid,mode,states){
 const v=plan[cid]?.[mode];if(!v)return null;
 let current=v.default;
 for(const state of registry.STATE_ORDER)if(states.includes(state)&&Object.hasOwn(v.states,state))current=v.states[state];
 return current;
}
// Does not alter opacity/filter of children. Fallback is deliberately opaque.
export function glassStyle(glass,supported){
 if(!glass)return undefined;
 if(!supported)return {backgroundColor:glass.fallback};
 const rgb=glass.tint.slice(1).match(/../g).map(x=>parseInt(x,16));
 return {backgroundColor:'rgba('+rgb.join(',')+','+glass.opacity+')',backdropFilter:'blur('+glass.blur+'px)',WebkitBackdropFilter:'blur('+glass.blur+'px)'};
}
