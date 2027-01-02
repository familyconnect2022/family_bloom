// Pure controlled-input contracts. No auth, storage, network, logging or business action.
export const OTP_LENGTH=6;
export function acceptsOtpEdit(value){return typeof value==='string'&&value.length<=OTP_LENGTH&&!/[^0-9]/.test(value);}
export function otpState(value,{busy=false,disabled=false,editable=true,error=false,focused=false}={}){
 const valid=acceptsOtpEdit(value)&&value.length===OTP_LENGTH;
 const blocked=busy||disabled||!editable;
 return {valid,canVerify:valid&&!blocked,busy,disabled,editable:!blocked,error:!!error,focused:focused&&!disabled&&!busy,empty:value==='',complete:typeof value==='string'&&value.length===OTP_LENGTH};
}
// VN mobile semantics from Bắp L3. Reject malformed +84 BEFORE generic E.164 shape.
// International shape only, not validation of a national numbering plan.
export function normalizePhone(raw){
 if(typeof raw!=='string')return null;
 const clean=raw.replace(/[\s().-]/g,'');
 if(/^0[35789][0-9]{8}$/.test(clean))return '+84'+clean.slice(1);
 if(/^84[35789][0-9]{8}$/.test(clean))return '+'+clean;
 if(clean.startsWith('+84'))return /^\+84[35789][0-9]{8}$/.test(clean)?clean:null;
 return /^\+[1-9][0-9]{7,14}$/.test(clean)?clean:null;
}
export function phoneState(value,{busy=false,disabled=false,editable=true,error=false,focused=false}={}){
 const normalized=normalizePhone(value),blocked=busy||disabled||!editable;
 return {normalized,valid:normalized!==null,canSend:normalized!==null&&!blocked,busy,disabled,editable:!blocked,error:!!error,focused:focused&&!disabled&&!busy,empty:value===''};
}
