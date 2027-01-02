// BIC visual authoring projection for admitted native hosts only.
// Uses canonical CID registry and canonical PNG verification, never native data.
const ADMITTED_HOSTS=new Set(['Card','Button','TextInput','Loading','Toast']);
const MODES=['light','dark'];
const POSITIONS=['leading','trailing'];
const own=(o,k)=>Object.hasOwn(o,k);
const object=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const exact=(v,required,allowed=required)=>object(v)&&required.every(k=>own(v,k))&&Object.keys(v).every(k=>allowed.includes(k));
const need=(ok,msg)=>{if(!ok)throw Error('F01 decoration '+msg);};
const empty=Object.freeze({});
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export function prepareDecorations(compiler,registry,admittedCids,pkg){
 if(pkg===undefined)return empty;
 need(exact(pkg,['version','assets','components'])&&pkg.version===1&&object(pkg.assets)&&object(pkg.components),'package shape/version');
 const assets=Object.entries(pkg.assets);
 need(assets.length<=8,'asset count');
 const uris=new Map(),used=new Set();
 for(const [sha,a] of assets){
  need(hash(sha)&&exact(a,['mime','byteLength','width','height','base64'])&&a.mime==='image/png'&&
   int(a.byteLength,33,131072)&&int(a.width,1,512)&&int(a.height,1,512)&&
   typeof a.base64==='string'&&a.base64.length<=174764&&/^[A-Za-z0-9+/]+={0,2}$/.test(a.base64),'asset metadata/encoding');
  const bytes=Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0));
  compiler.verifyAssetBytes({mime:a.mime,byteLength:a.byteLength,width:a.width,height:a.height},sha,bytes);
  uris.set(sha,'data:image/png;base64,'+compiler.encodeAsset(bytes));
 }
 const plan={};
 for(const [cid,design] of Object.entries(pkg.components)){
  need(admittedCids.includes(cid)&&ADMITTED_HOSTS.has(registry.BY_CID[cid]?.host),'unadmitted CID '+cid);
  need(exact(design,MODES),'both modes required');
  const modes={};
  for(const mode of MODES){
   const slots=design[mode];need(exact(slots,[],POSITIONS),'unsupported decoration region');
   const result={};
   for(const [position,slot] of Object.entries(slots)){
    if(slot===null)continue; // Hidden means no node, no reserved space.
    need(exact(slot,['asset','size'])&&hash(slot.asset)&&uris.has(slot.asset)&&int(slot.size,8,32),'asset or size');
    used.add(slot.asset);result[position]=Object.freeze({uri:uris.get(slot.asset),size:slot.size});
   }
   modes[mode]=Object.freeze(result);
  }
  plan[cid]=Object.freeze(modes);
 }
 need(used.size===assets.length,'unused asset');
 return Object.freeze(plan);
}
