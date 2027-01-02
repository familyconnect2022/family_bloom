// Additive native foundation. No screen, auth, provider or global renderer change.
// Canonical BIC theme projection for Android is not yet connected to these hosts.
import React,{forwardRef,useState,type ReactNode} from 'react';
import {ActivityIndicator,Pressable,View,TextInput,type TextInputProps,type ViewStyle} from 'react-native';
import {BloomText} from '../../components/ui/BloomText';
import {BloomScaledInput} from '../../components/ui/BloomScaledInput';
import {useBloomTheme} from '../BloomThemeProvider';
import {BLOOM_UI,WEB_SPACE,WEB_TYPE,WEB_WEIGHT} from '../bloomUiTokens';
import {cardState,type CardState,type ButtonState,type InputState,type InputRules} from './component-state';
import {useButtonInteraction,useInputInteraction,useStateSignal} from './use-component-state';
type NativeIcon=(color:string)=>ReactNode;
export type BicNativeButtonProps={label:string;variant?:'primary'|'secondary'|'ghost';icon?:NativeIcon;
 onPress:()=>void;disabled?:boolean;loading?:boolean;accessibilityLabel?:string;style?:ViewStyle;onStateChange?:(state:ButtonState)=>void};
export function BicNativeButton({label,variant='primary',icon,onPress,disabled=false,loading=false,accessibilityLabel,style,onStateChange}:BicNativeButtonProps){
 const {colors}=useBloomTheme();
 const {state,setPressed,setFocused,setHovered}=useButtonInteraction(disabled,loading,onStateChange);
 const foreground=variant==='primary'?colors.onPrimary:colors.primary;
 return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel??label} accessibilityState={{disabled:state.locked,busy:state.busy}}
  disabled={state.locked} onPress={()=>{if(state.canPress)onPress();}}
  onPressIn={()=>setPressed(true)} onPressOut={()=>setPressed(false)} onFocus={()=>setFocused(true)} onBlur={()=>{setFocused(false);setPressed(false);}}
  onHoverIn={()=>setHovered(true)} onHoverOut={()=>{setHovered(false);setPressed(false);}}
  style={[{backgroundColor:variant==='primary'?colors.primary:variant==='ghost'?colors.background:colors.card,
   borderColor:colors.primary,borderWidth:2,borderRadius:BLOOM_UI.button.radius,paddingHorizontal:WEB_SPACE.md,paddingVertical:WEB_SPACE.sm,
   flexDirection:'row',alignItems:'center',justifyContent:'center',gap:WEB_SPACE.xs},style,
   {minHeight:BLOOM_UI.button.standard,minWidth:BLOOM_UI.button.standard,borderColor:state.focused?colors.focusBorder:colors.primary}]} >
  {icon?.(foreground)}<BloomText style={{color:foreground,fontWeight:WEB_WEIGHT.bold,flexShrink:1,textAlign:'center'}}>{label}</BloomText>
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
 const foreground=colors.primaryText;
 const slot=(v:ReactNode|NativeIcon)=>typeof v==='function'?v(foreground):v;
 return <View style={[{gap:WEB_SPACE.xs},containerStyle]}>
  {label&&<BloomText style={{color:foreground}}>{label}</BloomText>}
  <View style={{flexDirection:'row',alignItems:'center',gap:WEB_SPACE.xs,minHeight:BLOOM_UI.input.height,borderRadius:BLOOM_UI.input.radius,
    backgroundColor:colors.inputSurface,borderColor:error?colors.destructive:state.focused?colors.inputBorderFocus:colors.inputBorder,
    borderWidth:2,paddingHorizontal:WEB_SPACE.md}}>
   {leading!=null&&<View>{slot(leading)}</View>}
   <BloomScaledInput {...props} ref={ref} editable={state.editable} accessibilityLabel={accessibilityLabel??label??props.placeholder}
     accessibilityState={{...props.accessibilityState,disabled:state.disabled,busy:state.busy}}
     onChangeText={value=>{if(!state.editable)return;if(props.value===undefined)setObserved(value);if(value!==(props.value??observed))markDirty();props.onChangeText?.(value);}}
     onFocus={e=>{setFocused(true);onFocus?.(e);}} onBlur={e=>{setFocused(false);setPressed(false);markTouched();onBlur?.(e);}}
     onPointerDown={e=>{setPressed(true);props.onPointerDown?.(e);}} onPointerUp={e=>{setPressed(false);props.onPointerUp?.(e);}}
     onPointerCancel={e=>{setPressed(false);props.onPointerCancel?.(e);}} onPointerEnter={e=>{setHovered(true);props.onPointerEnter?.(e);}}
     onPointerLeave={e=>{setHovered(false);setPressed(false);props.onPointerLeave?.(e);}}
     placeholderTextColor={props.placeholderTextColor??colors.inputPlaceholder}
     style={[{flex:1,minWidth:0,minHeight:BLOOM_UI.input.height,paddingVertical:WEB_SPACE.sm,color:foreground,fontSize:WEB_TYPE.input},style]}/>
   {trailing!=null&&<View>{slot(trailing)}</View>}
  </View>
  {error?<BloomText accessibilityRole="alert" accessibilityLiveRegion="polite" style={{color:colors.destructive}}>{error}</BloomText>:
   hint?<BloomText style={{color:foreground}}>{hint}</BloomText>:null}
 </View>;
});
export type BicNativeCardProps={children:ReactNode;title?:ReactNode;media?:ReactNode;leading?:ReactNode;actions?:ReactNode;style?:ViewStyle;
 loading?:boolean;error?:boolean;empty?:boolean;selected?:boolean;onStateChange?:(state:CardState)=>void;statusContent?:(state:CardState)=>ReactNode};
export function BicNativeCard({children,title,media,leading,actions,style,loading=false,error=false,empty=false,selected=false,onStateChange,statusContent}:BicNativeCardProps){
 const {colors}=useBloomTheme();const state=cardState({loading,error,empty,selected});useStateSignal(state,onStateChange);
 return <View accessibilityState={{busy:state.loading,selected:state.selected}} style={[{backgroundColor:colors.card,borderColor:colors.border,borderWidth:1,
  borderRadius:BLOOM_UI.card.radius,padding:BLOOM_UI.layout.cardPadding,gap:WEB_SPACE.sm},style]}>
  {title}{children}{media}{leading}{actions}{statusContent?.(state)}
 </View>;
}
