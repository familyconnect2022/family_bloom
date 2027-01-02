import {useEffect,useRef,useState} from 'react';
import {buttonState,inputState,type InputFlags,type InputRules,type ButtonState,type InputState} from './component-state';
// Only state metadata (no native value, identity or event) is emitted; no repeated onStateChange
// when a caller changes callback identity or the raw value stays in the same derived state.
export function useStateSignal<T extends Record<string,unknown>>(state:T,callback?: (state:T)=>void) {
 const current=useRef(callback);current.current=callback;
 const previous=useRef<string|undefined>(undefined);
 const key=JSON.stringify(state);
 useEffect(()=>{if(!current.current){previous.current=undefined;return;}if(previous.current!==key){previous.current=key;current.current(state);}},[key,callback]);
}
export function useButtonInteraction(disabled:boolean,busy:boolean,onStateChange?: (s:ButtonState)=>void) {
 const [focused,setFocused]=useState(false),[pressed,setPressed]=useState(false),[hovered,setHovered]=useState(false);
 const state=buttonState({disabled,busy,focused,pressed,hovered});
 useEffect(()=>{if(state.locked){setPressed(false);setHovered(false);}},[state.locked]);
 useStateSignal(state,onStateChange);
 return {state,setFocused,setPressed,setHovered};
}
export function useInputInteraction(value:string,flags:InputFlags,rules?:InputRules,onStateChange?: (s:InputState)=>void) {
 const [focused,setFocused]=useState(false),[pressed,setPressed]=useState(false),[hovered,setHovered]=useState(false);
 const [touched,setTouched]=useState(false),[dirty,setDirty]=useState(false);
 const state=inputState(value,{...flags,focused,pressed,hovered,touched,dirty},rules);
 useEffect(()=>{if(!state.editable){setPressed(false);setHovered(false);}},[state.editable]);
 useStateSignal(state,onStateChange);
 return {state,setFocused,setPressed,setHovered,markTouched:()=>setTouched(true),markDirty:()=>setDirty(true)};
}
