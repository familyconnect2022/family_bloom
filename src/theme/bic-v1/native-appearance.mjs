// Android uses exact Web canonical compiler/registry and existing F01 local session.
// Engineering seeds only: no authored Theme import, remote input or asset/effect substitute.
import * as compiler from '../../../bcs-pilot/v3/bcs-core-v3.mjs';
import * as registry from '../../../bcs-pilot/v3/bcs-registry-v3.mjs';
import * as slots from '../c44/bcs-native-slots.mjs';
import {getBloomColors} from '../palette.ts';
import {IDS,makeTemplate,createLocalSession} from './local-default.mjs';
import {makeStarterVisualSeed} from './starter-visual-seed.mjs';
import {normalizeNativePaint} from './appearance-projection.mjs';
const scoped=new WeakSet();
const supported=new Set(['button.primary','button.secondary','button.ghost','input.outlined','input.android.otp','card.standard']);
const host={nativePlan(stage,cid,family,mode,states){
 const p=stage.prepared.compile(cid,mode,states);
 if(p.host!==family||p.layers.length||p.animation)throw Error('Android base native projection only');
 return {...p,style:normalizeNativePaint(p.style)};
}};
let bundles;
export function openNativeAppearance({phase,selection,systemMode}={}){
 if(phase!=='signed-out')return null;
 try{
  bundles??=Object.freeze(Object.fromEntries(IDS.map(id=>[id,makeStarterVisualSeed(makeTemplate(registry,getBloomColors,id))])));
  const s=createLocalSession({compiler,registry,host,slots,bundles,selection,systemMode,phase});
  if(s)scoped.add(s);
  return s;
 }catch{return null;}
}
export function resolveNativeAppearance({phase,session,cid,family,states=[],nativeSlots}={}){
 if(phase!=='signed-out'||!scoped.has(session)||!supported.has(cid)||registry.BY_CID[cid]?.host!==family||
 !Array.isArray(states)||states.some(s=>!registry.BY_CID[cid].states.includes(s)))return null;
 try{
  const p=session.plan(cid,family,states,nativeSlots);
  if(p.native.layers.length||p.glass||Object.keys(p.decorations).length)return null;
  return {style:p.native.style,slotStyles:p.native.slotStyles};
 }catch{return null;}
}
