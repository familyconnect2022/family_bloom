export type CanonicalStyle=Readonly<{
 background:string;foreground:string;border:string;radius:number;padding:number;gap:number;
 paddingTop?:number;paddingRight?:number;paddingBottom?:number;paddingLeft?:number;
 minHeight?:number;fontSize:number;fontWeight:'400'|'500'|'600'|'700'|'800';fontRole?:string;
 placeholderColor?:string;caretColor?:string;focusColor?:string;errorColor?:string;iconColor?:string;indicatorColor?:string;
}>;
export type SlotTypography=Readonly<Partial<Pick<CanonicalStyle,'fontSize'|'fontWeight'|'fontRole'>>>;
export type SlotStyles=Readonly<Record<string,SlotTypography>>;
type Frame=Readonly<{backgroundColor:string;borderColor:string;borderRadius:number;paddingTop:number;paddingRight:number;paddingBottom:number;paddingLeft:number;gap:number;minHeight?:number}>;
type Typography=Readonly<{color:string;fontSize:number;fontWeight:CanonicalStyle['fontWeight'];fontRole?:string}>;
export function supportsSlotTypography(cid:string,slots?:SlotStyles):boolean;
export function normalizeNativePaint(s:CanonicalStyle):CanonicalStyle;
export function projectFrame(s?:CanonicalStyle):Frame|undefined;
export function projectInputFrame(s?:CanonicalStyle):Omit<Frame,'paddingTop'|'paddingBottom'>|undefined;
export function projectTypography(s?:CanonicalStyle,slots?:SlotStyles,slot?:string,onlyOverride?:boolean):Typography|undefined;
export function projectInputEditor(s?:CanonicalStyle,slots?:SlotStyles): (Typography&{paddingTop:number;paddingBottom:number;caretColor?:string})|undefined;
