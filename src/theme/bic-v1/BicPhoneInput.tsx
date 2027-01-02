import React,{useEffect,useRef,useState} from 'react';
import {BicNativeInput} from './P0Native';
import {phoneState,type PhoneState} from './input-state.mjs';

export type BicPhoneInputProps=Omit<React.ComponentProps<typeof BicNativeInput>,'value'|'defaultValue'|'onChangeText'|'keyboardType'|'inputMode'|'autoComplete'|'onFocus'|'onBlur'|'onStateChange'|'multiline'|'secureTextEntry'> & {
 value:string;onChangeText:(value:string)=>void;onStateChange?:(state:PhoneState)=>void;onFocus?:()=>void;onBlur?:()=>void;
};
// Controlled raw input; no network, auth action, or automatic normalization of edits.
export const BicPhoneInput=React.forwardRef<React.ElementRef<typeof BicNativeInput>,BicPhoneInputProps>(function BicPhoneInput({value,onChangeText,busy=false,disabled=false,editable=true,error,onStateChange,onFocus,onBlur,...props},ref){
 const [focused,setFocused]=useState(false);
 const state=phoneState(value,{busy:busy||props.accessibilityState?.busy===true,disabled:disabled||props.accessibilityState?.disabled===true,editable,error:!!error,focused});
 const callback=useRef(onStateChange);callback.current=onStateChange;
 useEffect(()=>{callback.current?.(state);},[state.normalized,state.valid,state.canSend,state.busy,state.disabled,state.editable,state.error,state.focused,state.empty]);
 return <BicNativeInput {...props} ref={ref} value={value} error={error} disabled={state.disabled} busy={state.busy} editable={state.editable}
 keyboardType="phone-pad" inputMode="tel" autoComplete="tel" multiline={false} secureTextEntry={false}
 onChangeText={v=>{if(state.editable&&v!==value)onChangeText(v);}} onFocus={()=>{setFocused(true);onFocus?.();}} onBlur={()=>{setFocused(false);onBlur?.();}}/>;
});
