// Paint only: no second field or value. Keep native selection when cells cannot fit.
import {acceptsOtpEdit,OTP_LENGTH} from './input-state.mjs';
export function otpNativeLayout({value,width,font,preferredGap=6,selection,screenReader,admitted,length=6}){
 const gap=Math.max(4,Math.min(12,preferredGap)),fitGap=width>=OTP_LENGTH*32+5*gap?gap:4;
 const cells=admitted===true&&screenReader===false&&length===OTP_LENGTH&&acceptsOtpEdit(value)&&
 Number.isFinite(width)&&width>=OTP_LENGTH*32+5*fitGap&&Number.isFinite(font)&&font>0&&font<=32&&
 selection?.start===selection?.end&&Number.isInteger(selection?.start)&&selection.start>=0&&selection.start<=value.length;
 return {cells,gap:fitGap,active:Math.min(OTP_LENGTH-1,Math.max(0,selection?.start??0))};
}
