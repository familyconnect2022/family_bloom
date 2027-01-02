// Additive native foundation. No screen, auth, provider or global renderer change.
// Bounded canonical base projection, opt-in engineering seed; no artwork/glass admission.
import React,{createContext,useContext,forwardRef,useState,type ReactNode} from 'react';
import {ActivityIndicator,Pressable,View,TextInput,type TextInputProps,type ViewStyle} from 'react-native';
import {BloomText} from '../../components/ui/BloomText';
import {BloomScaledInput} from '../../components/ui/BloomScaledInput';
import {useBloomTheme} from '../BloomThemeProvider';
import {BLOOM_UI,WEB_SPACE,WEB_TYPE,WEB_WEIGHT} from '../bloomUiTokens';
import {openNativeAppearance,resolveNativeAppearance,type NativeAppearanceSession} from './native-appearance.mjs';
import {projectFrame,projectTypography,projectInputFrame,projectInputEditor,type CanonicalStyle,type SlotStyles} from './appearance-projection.mjs';
import {cardState,type CardState,type ButtonState,type InputState,type InputRules} from './component-state';
import {useButtonInteraction,useInputInteraction,useStateSignal} from './use-component-state';
const AppearanceScope=createContext<{phase:string;session:NativeAppearanceSession|null}>({phase:'unknown',session:null});
// Snapshot each verified signed-out screen session; never grants auth or switches per render.
export function BicNativeAppearanceScope({phase,selection,systemMode,children}:{phase:string;selection?:{palette:string;mode:string};systemMode?:string;children:ReactNode}){
 const [session]=useState(()=>openNativeAppearance({phase,selection,systemMode}));
 return <AppearanceScope.Provider value={{phase,session}}>{children}</AppearanceScope.Provider>;
}
const present=(v:unknown)=>v==null||typeof v==='boolean'?null:'native-slot';
export function useBaseAppearance(cid:string,family:string,states:string[],nativeSlots:Record<string,unknown>){
 const scope=useContext(AppearanceScope);return resolveNativeAppearance({...scope,cid,family,states,nativeSlots});
}
// Logical roles map to native system fonts; device/visual parity still needs verification.
export function fontRole(role?:string){switch(role){case 'body-sans':return {fontFamily:'sans-serif',fontStyle:'normal' as const};case 'display-serif':return {fontFamily:'serif',fontStyle:'normal' as const};case 'editorial-italic':return {fontFamily:'serif',fontStyle:'italic' as const};default:return {};}}
function ink(s?:CanonicalStyle,slots?:SlotStyles,slot?:string,onlyOverride=false){const t=projectTypography(s,slots,slot,onlyOverride);if(!t)return undefined;const {fontRole:role,...style}=t;return {...style,...fontRole(role)};}
type NativeIcon=(color:string)=>ReactNode;
export type BicNativeButtonProps={label:string;variant?:'primary'|'secondary'|'ghost';icon?:NativeIcon;
 onPress:()=>void;disabled?:boolean;loading?:boolean;accessibilityLabel?:string;style?:ViewStyle;onStateChange?:(state:ButtonState)=>void};
export function BicNativeButton({label,variant='primary',icon,onPress,disabled=false,loading=false,accessibilityLabel,style,onStateChange}:BicNativeButtonProps){
 const {colors}=useBloomTheme();
 const {state,setPressed,setFocused,setHovered}=useButtonInteraction(disabled,loading,onStateChange);
 const states=[...(state.hovered?['hover']:[]),...(state.pressed?['pressed']:[]),...(state.focused?['focus']:[]),...(disabled?['disabled']:[]),...(loading?['loading']:[])];
 const p=useBaseAppearance('button.'+variant,'Button',states,{title:present(label),icon:present(icon),loading:loading?'native-loading':null}),s=p?.style;
 const foreground=s?.foreground??(variant==='primary'?colors.onPrimary:colors.primary);
 return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel??label} accessibilityState={{disabled:state.locked,busy:state.busy}}
  disabled={state.locked} onPress={()=>{if(state.canPress)onPress();}}
  onPressIn={()=>setPressed(true)} onPressOut={()=>setPressed(false)} onFocus={()=>setFocused(true)} onBlur={()=>{setFocused(false);setPressed(false);}}
  onHoverIn={()=>setHovered(true)} onHoverOut={()=>{setHovered(false);setPressed(false);}}
  style={[{backgroundColor:variant==='primary'?colors.primary:variant==='ghost'?colors.background:colors.card,
   borderColor:colors.primary,borderWidth:2,borderRadius:BLOOM_UI.button.radius,paddingHorizontal:WEB_SPACE.md,paddingVertical:WEB_SPACE.sm,
   flexDirection:'row',alignItems:'center',justifyContent:'center',gap:WEB_SPACE.xs},style,projectFrame(s),
   {minHeight:Math.max(BLOOM_UI.button.standard,s?.minHeight??0),minWidth:BLOOM_UI.button.standard,borderColor:state.focused?(s?.focusColor??colors.focusBorder):(s?.border??colors.primary)}]} >
  {icon?.(s?.iconColor??foreground)}<BloomText style={[{color:foreground,fontWeight:WEB_WEIGHT.bold,flexShrink:1,textAlign:'center'},ink(s,p?.slotStyles,'title')]}>{label}</BloomText>
  {loading&&<ActivityIndicator color={foreground} size="small"/>}
 </Pressable>;
}
export type BicNativeInputProps=TextInputProps&{label?:string;error?:string;hint?:string;containerStyle?:ViewStyle;
 leading?:ReactNode|NativeIcon;trailing?:ReactNode|NativeIcon;disabled?:boolean;busy?:boolean;rules?:InputRules;onStateChange?:(state:InputState)=>void};
export const BicNativeInput=forwardRef<TextInput,BicNativeInputProps>(function BicNativeInput({
 label,error,hint,containerStyle,style,leading,trailing,disabled=false,busy=false,rules,onStateChange,editable,onFocus,onBlur,accessibilityLabel,...props
},ref){
 const {colors}=useBloomTheme();
 const [observed,setObserved]=useState(props.defaultValue??'');
 const {state,setFocused,setPressed,setHovered,markTouched,markDirty}=useInputInteraction(props.value??observed,{
 disabled:disabled||props.accessibilityState?.disabled===true,busy:busy||props.accessibilityState?.busy===true,editable,error:!!error},rules,onStateChange);
 const locked=state.disabled||state.busy;
 const states=[...(state.focused?['focus']:[]),...(state.hovered?['hover']:[]),...(state.pressed?['pressed']:[]),...(error?['error']:[]),...(state.readOnly?['readOnly']:[]),...(locked?['disabled']:[])];
 const p=useBaseAppearance('input.outlined','TextInput',states,{label:present(label),input:'native-input',leading:present(leading),trailing:present(trailing),helper:present(hint),error:present(error)}),s=p?.style;
 const foreground=s?.foreground??colors.primaryText,editor=projectInputEditor(s,p?.slotStyles);
 const slot=(v:ReactNode|NativeIcon)=>typeof v==='function'?v(s?.iconColor??foreground):v;
 return <View style={[{gap:WEB_SPACE.xs},containerStyle]}>
  {label&&<BloomText style={[{color:foreground},ink(s,p?.slotStyles,'label',true)]}>{label}</BloomText>}
  <View style={{flexDirection:'row',alignItems:'center',gap:WEB_SPACE.xs,borderRadius:BLOOM_UI.input.radius,
    backgroundColor:colors.inputSurface,borderWidth:2,paddingLeft:WEB_SPACE.md,paddingRight:WEB_SPACE.md,
    ...projectInputFrame(s),minHeight:Math.max(BLOOM_UI.input.height,s?.minHeight??0),
    borderColor:error?(s?.errorColor??colors.destructive):state.focused?(s?.focusColor??colors.inputBorderFocus):(s?.border??colors.inputBorder)}}>
   {leading!=null&&<View>{slot(leading)}</View>}
   <BloomScaledInput {...props} ref={ref} editable={state.editable} accessibilityLabel={accessibilityLabel??label??props.placeholder}
     accessibilityState={{...props.accessibilityState,disabled:state.disabled,busy:state.busy}}
     onChangeText={value=>{if(!state.editable)return;if(props.value===undefined)setObserved(value);if(value!==(props.value??observed))markDirty();props.onChangeText?.(value);}}
     onFocus={e=>{setFocused(true);onFocus?.(e);}} onBlur={e=>{setFocused(false);setPressed(false);markTouched();onBlur?.(e);}}
     onPointerDown={e=>{setPressed(true);props.onPointerDown?.(e);}} onPointerUp={e=>{setPressed(false);props.onPointerUp?.(e);}}
     onPointerCancel={e=>{setPressed(false);props.onPointerCancel?.(e);}} onPointerEnter={e=>{setHovered(true);props.onPointerEnter?.(e);}}
     onPointerLeave={e=>{setHovered(false);setPressed(false);props.onPointerLeave?.(e);}}
     placeholderTextColor={s?.placeholderColor??props.placeholderTextColor??colors.inputPlaceholder} cursorColor={s?.caretColor??props.cursorColor}
     style={[{flex:1,minWidth:0,minHeight:BLOOM_UI.input.height,paddingVertical:WEB_SPACE.sm,color:foreground,fontSize:WEB_TYPE.input},style,editor?{paddingTop:editor.paddingTop,paddingBottom:editor.paddingBottom,color:editor.color,fontSize:editor.fontSize,fontWeight:editor.fontWeight,...fontRole(editor.fontRole)}:undefined]}/>
   {trailing!=null&&<View>{slot(trailing)}</View>}
  </View>
  {error?<BloomText accessibilityRole="alert" accessibilityLiveRegion="polite" style={[ink(s,p?.slotStyles,'error',true),{color:s?.errorColor??colors.destructive}]}>{error}</BloomText>:
   hint?<BloomText style={[{color:foreground},ink(s,p?.slotStyles,'helper',true)]}>{hint}</BloomText>:null}
 </View>;
});
export type BicNativeCardProps={children:ReactNode;title?:ReactNode;media?:ReactNode;leading?:ReactNode;actions?:ReactNode;style?:ViewStyle;
 loading?:boolean;error?:boolean;empty?:boolean;selected?:boolean;onStateChange?:(state:CardState)=>void;statusContent?:(state:CardState)=>ReactNode};
export function BicNativeCard({children,title,media,leading,actions,style,loading=false,error=false,empty=false,selected=false,onStateChange,statusContent}:BicNativeCardProps){
 const {colors}=useBloomTheme();const state=cardState({loading,error,empty,selected});useStateSignal(state,onStateChange);
 const p=useBaseAppearance('card.standard','Card',[...(loading?['loading']:[]),...(error?['error']:[]),...(selected?['selected']:[])],{body:present(children),title:present(title),media:present(media),leading:present(leading),actions:present(actions)});
 return <View accessibilityState={{busy:state.loading,selected:state.selected}} style={[{backgroundColor:colors.card,borderColor:colors.border,borderWidth:1,
  borderRadius:BLOOM_UI.card.radius,padding:BLOOM_UI.layout.cardPadding,gap:WEB_SPACE.sm},style,projectFrame(p?.style)]}>
  {title}{children}{media}{leading}{actions}{statusContent?.(state)}
 </View>;
}
