import React,{useEffect,useRef,useState,useReducer} from 'react';
import {AccessibilityInfo,Text,TextInput,View,StyleSheet,useWindowDimensions} from 'react-native';
import {useBloomTheme} from '../BloomThemeProvider';
import {useA3Typography} from '../../appearance3/useAppearance3';
import {useBaseAppearance,fontRole} from './P0Native';
import {projectTypography} from './appearance-projection.mjs';
import {acceptsOtpEdit,otpState,OTP_LENGTH,type OtpState} from './input-state.mjs';
import {otpNativeLayout} from './otp-native-layout.mjs';

export type BicOtpInputProps={
 value:string;onChangeText:(value:string)=>void;length?:6;label?:string;accessibilityLabel:string;
 error?:string;busy?:boolean;disabled?:boolean;editable?:boolean;
 onFocus?:()=>void;onBlur?:()=>void;onStateChange?:(state:OtpState)=>void;
};
// One native TextInput remains mounted across paint modes. Cells are non-interactive
// and hidden from accessibility; range selection/large fonts use the native field.
export const BicOtpInput=React.forwardRef<TextInput,BicOtpInputProps>(function BicOtpInput({
 value,onChangeText,length=6,label,accessibilityLabel,error,busy=false,disabled=false,editable=true,onFocus,onBlur,onStateChange
},ref){
 const {colors}=useBloomTheme(),typography=useA3Typography(),{fontScale}=useWindowDimensions();
 const [focused,setFocused]=useState(false),[pressed,setPressed]=useState(false),[hover,setHover]=useState(false);
 const [selection,setSelection]=useState({start:0,end:0}),[width,setWidth]=useState(0),[screenReader,setScreenReader]=useState<boolean|null>(null);
 const [,restoreControlledValue]=useReducer((n:number)=>n+1,0);
 const state=otpState(value,{busy,disabled,editable,error:!!error,focused});
 const callback=useRef(onStateChange);callback.current=onStateChange;
 useEffect(()=>{callback.current?.(state);},[state.valid,state.canVerify,state.busy,state.disabled,state.editable,state.error,state.focused,state.empty,state.complete]);
 useEffect(()=>{let alive=true,changed=false;const sub=AccessibilityInfo.addEventListener('screenReaderChanged',v=>{changed=true;if(alive)setScreenReader(v);});
 AccessibilityInfo.isScreenReaderEnabled().then(v=>{if(alive&&!changed)setScreenReader(v);}).catch(()=>{});
 return ()=>{alive=false;sub.remove();};},[]);
 const p=useBaseAppearance('input.android.otp','OTPInput',[...(state.focused?['focus']:[]),...(state.editable&&pressed?['pressed']:[]),...(state.editable&&hover?['hover']:[]),...(error?['error']:[]),...(!state.editable?['disabled']:[])],
 {label:label?'native-label':null,input:'native-input',cellDisplay:'native-cell-display',error:error?'native-error':null});
 const s=p?.style,editor=projectTypography(s,p?.slotStyles,'input'),font=(editor?.fontSize??16)*typography.scale/100;
 const slot=(name:string)=>{const t=projectTypography(s,p?.slotStyles,name,true);return t?{fontSize:t.fontSize*typography.scale/100,fontWeight:t.fontWeight,...fontRole(t.fontRole)}:undefined;};
 const layout=otpNativeLayout({value,width,font:font*fontScale,preferredGap:s?.gap,selection,screenReader,admitted:!!p,length});
 const height=Math.max(48,s?.minHeight??48,Math.ceil(font*fontScale*1.4+16));
 const radius=s?.radius??8,ink=s?.foreground??colors.primaryText,bg=s?.background??colors.inputSurface;
 const border=error?(s?.errorColor??colors.destructive):(s?.border??colors.inputBorder),focus=s?.focusColor??colors.inputBorderFocus;
 const textStyle={fontSize:font,fontWeight:editor?.fontWeight??'400' as const,...fontRole(editor?.fontRole)};
 return <View style={{gap:4,width:'100%',minWidth:0}}>
  {label&&<Text style={[{color:ink},slot('label')]}>{label}</Text>}
  <View style={{paddingTop:s?.paddingTop??s?.padding??0,paddingRight:s?.paddingRight??s?.padding??0,paddingBottom:s?.paddingBottom??s?.padding??0,paddingLeft:s?.paddingLeft??s?.padding??0}}>
   <View onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={{minHeight:height,width:'100%'}}>
    {layout.cells&&<View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{flexDirection:'row',gap:layout.gap,minHeight:height}}>
     {Array.from({length:OTP_LENGTH},(_,i)=><View key={i} style={{flex:1,minWidth:0,height,borderRadius:radius,borderWidth:state.focused&&layout.active===i?2:1,borderColor:state.focused&&layout.active===i?focus:border,backgroundColor:bg,alignItems:'center',justifyContent:'center'}}>
      <Text style={[{color:ink},textStyle]}>{value[i]??''}</Text>
     </View>)}
    </View>}
    <TextInput ref={ref} value={value} editable={state.editable} accessibilityLabel={accessibilityLabel} accessibilityHint={error||undefined} accessibilityState={{disabled:state.disabled,busy:state.busy}}
     keyboardType="number-pad" inputMode="numeric" autoComplete="sms-otp" importantForAutofill="yes" autoCorrect={false} autoCapitalize="none" multiline={false} underlineColorAndroid="transparent"
     caretHidden={layout.cells} selectionColor={focus}
     onChangeText={v=>{if(state.editable&&acceptsOtpEdit(v)&&v!==value)onChangeText(v);else if(v!==value)restoreControlledValue();}}
     onSelectionChange={e=>setSelection(e.nativeEvent.selection)}
     onFocus={()=>{setFocused(true);onFocus?.();}} onBlur={()=>{setFocused(false);setPressed(false);onBlur?.();}}
     onPressIn={()=>setPressed(true)} onPressOut={()=>setPressed(false)} onPointerEnter={()=>setHover(true)} onPointerLeave={()=>{setHover(false);setPressed(false);}}
     style={[{minHeight:height,width:'100%',paddingHorizontal:8,paddingVertical:0,borderRadius:radius,borderWidth:state.focused?2:1,borderColor:state.focused?focus:border,backgroundColor:bg,color:ink},textStyle,
       layout.cells&&[StyleSheet.absoluteFill,{borderWidth:0,backgroundColor:'transparent',color:'transparent'}]]}/>
   </View>
  </View>
  {error&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[slot('error'),{color:s?.errorColor??colors.destructive}]}>{error}</Text>}
 </View>;
});
