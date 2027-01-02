// Projection of EXISTING canonical BCS v3 resolved style, not a schema or renderer.
// Native hosts remain responsible for geometry minima, font scaling, and hit targets.
const slotNames=Object.freeze({
 'button.primary':['title'],'button.secondary':['title'],'button.ghost':['title'],
 'input.outlined':['label','input','helper','error'],
 'input.android.otp':['label','input','error']
});
export function supportsSlotTypography(cid,slots={}){
 return Object.keys(slots).every(slot=>(slotNames[cid]??[]).includes(slot));
}
const paint=value=>value==='none'?'transparent':value;
export function normalizeNativePaint(s){
 return {...s,background:paint(s.background),border:paint(s.border)};
}
export function projectFrame(s){
 if(!s)return undefined;
 return {backgroundColor:paint(s.background),borderColor:paint(s.border),borderRadius:s.radius,
  paddingTop:s.paddingTop??s.padding,paddingRight:s.paddingRight??s.padding,
  paddingBottom:s.paddingBottom??s.padding,paddingLeft:s.paddingLeft??s.padding,
  gap:s.gap,minHeight:s.minHeight};
}
// Split input frame and editor padding so it is never applied twice.
export function projectInputFrame(s){
 if(!s)return undefined;
 const frame=projectFrame(s);
 const {paddingTop,paddingBottom,...outer}=frame;
 return outer;
}
export function projectTypography(s,slots,slot,onlyOverride=false){
 if(!s)return undefined;
 const local=slots?.[slot];
 if(onlyOverride&&!local)return undefined;
 return {color:s.foreground,fontSize:local?.fontSize??s.fontSize,fontWeight:local?.fontWeight??s.fontWeight,fontRole:local?.fontRole??s.fontRole};
}
export function projectInputEditor(s,slots){
 if(!s)return undefined;
 return {...projectTypography(s,slots,'input'),paddingTop:s.paddingTop??s.padding,paddingBottom:s.paddingBottom??s.padding,caretColor:s.caretColor};
}
