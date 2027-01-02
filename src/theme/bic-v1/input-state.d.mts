export const OTP_LENGTH:6;
export type InputConditions=Readonly<{busy?:boolean;disabled?:boolean;editable?:boolean;error?:boolean;focused?:boolean}>;
export type OtpState=Readonly<{valid:boolean;canVerify:boolean;busy:boolean;disabled:boolean;editable:boolean;error:boolean;focused:boolean;empty:boolean;complete:boolean}>;
export type PhoneState=Readonly<{normalized:string|null;valid:boolean;canSend:boolean;busy:boolean;disabled:boolean;editable:boolean;error:boolean;focused:boolean;empty:boolean}>;
export function acceptsOtpEdit(value:unknown):boolean;
export function otpState(value:string,conditions?:InputConditions):OtpState;
export function normalizePhone(value:string):string|null;
export function phoneState(value:string,conditions?:InputConditions):PhoneState;
