// BIC component-local state contract. Mirror exact bytes in the two app repos.
// No theme, network, storage, timers, provider calls or domain authorization.
export type InteractionFlags = Readonly<{disabled?:boolean;busy?:boolean;focused?:boolean;pressed?:boolean;hovered?:boolean}>;
export function buttonState(flags:InteractionFlags={}) {
 const disabled=!!flags.disabled,busy=!!flags.busy,locked=disabled||busy;
 return {disabled,busy,locked,canPress:!locked,focused:!locked&&!!flags.focused,pressed:!locked&&!!flags.pressed,hovered:!locked&&!!flags.hovered} as const;
}
export type ButtonState=ReturnType<typeof buttonState>;
export type InputRules=Readonly<{required?:boolean;minLength?:number;maxLength?:number}>;
export type InputFlags=InteractionFlags&Readonly<{editable?:boolean;error?:boolean;touched?:boolean;dirty?:boolean}>;
export type InputIssue='required'|'minLength'|'maxLength'|'invalidRules'|null;
const limit=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function inputIssue(value:string,rules:InputRules={}):InputIssue {
 const {required=false,minLength,maxLength}=rules;
 if((minLength!==undefined&&!limit(minLength))||(maxLength!==undefined&&!limit(maxLength))||
    (minLength!==undefined&&maxLength!==undefined&&minLength>maxLength))return 'invalidRules';
 if(value.length===0)return required?'required':null;
 if(minLength!==undefined&&value.length<minLength)return 'minLength';
 if(maxLength!==undefined&&value.length>maxLength)return 'maxLength';
 return null;
}
export function inputState(value:string,flags:InputFlags={},rules:InputRules={}) {
 const disabled=!!flags.disabled,busy=!!flags.busy,readOnly=flags.editable===false,editable=!disabled&&!busy&&!readOnly;
 const issue=inputIssue(value,rules);
 // External error is separate from local syntactic validity; domain retry remains caller-owned.
 const valid=issue===null,error=!!flags.error;
 return {disabled,busy,readOnly,editable,focused:!disabled&&!busy&&!!flags.focused,
  pressed:editable&&!!flags.pressed,hovered:!disabled&&!busy&&!!flags.hovered,
  valid,issue,error,empty:value.length===0,touched:!!flags.touched,dirty:!!flags.dirty,
  canClear:editable&&value.length>0} as const;
}
export type InputState=ReturnType<typeof inputState>;
export type CardFlags=Readonly<{loading?:boolean;error?:boolean;empty?:boolean;selected?:boolean}>;
export function cardState(flags:CardFlags={}) {
 const loading=!!flags.loading,error=!!flags.error,empty=!!flags.empty,selected=!!flags.selected;
 const phase=loading?'loading':error?'error':empty?'empty':'ready';
 return {loading,error,empty,selected,phase} as const;
}
export type CardState=ReturnType<typeof cardState>;
