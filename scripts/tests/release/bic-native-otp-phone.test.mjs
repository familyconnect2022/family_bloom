import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptsOtpEdit,otpState,phoneState,normalizePhone} from '../../../src/theme/bic-v1/input-state.mjs';
import {otpNativeLayout} from '../../../src/theme/bic-v1/otp-native-layout.mjs';
test('OTP raw ASCII only; zero preserved; no truncation; disabled/busy/read-only lock',()=>{
 for(const v of ['', '0','012345'])assert.equal(acceptsOtpEdit(v),true);
 for(const v of ['0123456','01 2','１２３','١٢٣','1\n','a12345',null])assert.equal(acceptsOtpEdit(v),false);
 assert.equal(otpState('012345').canVerify,true);
 assert.equal(otpState('01234').canVerify,false);
 for(const c of [{busy:true},{disabled:true},{editable:false}])assert.equal(otpState('012345',c).canVerify,false);
 assert.equal(otpState('012345',{error:true}).error,true);
});
test('Phone same shared semantics, raw text remains caller-owned',()=>{
 assert.equal(normalizePhone('090 123 4567'),'+84901234567');
 assert.equal(normalizePhone('84901234567'),'+84901234567');
 assert.equal(normalizePhone('+84 90 123 4567'),'+84901234567');
 assert.equal(normalizePhone('+12025550123'),'+12025550123');
 for(const v of ['+840901234567','+84123456789','090123','abc'])assert.equal(normalizePhone(v),null);
 assert.equal(phoneState('0901234567').canSend,true);
 for(const c of [{busy:true},{disabled:true},{editable:false}])assert.equal(phoneState('0901234567',c).canSend,false);
});
const base={value:'0123',width:280,font:25,selection:{start:4,end:4},screenReader:false,admitted:true};
test('same native adapter supports different canonical gap/font; retains active cell',()=>{
 assert.deepEqual(otpNativeLayout({...base,preferredGap:12}),{cells:true,gap:12,active:4});
 assert.deepEqual(otpNativeLayout({...base,width:220,preferredGap:12,font:18}),{cells:true,gap:4,active:4});
 assert.equal(otpNativeLayout({...base,value:'012345',selection:{start:6,end:6}}).active,5);
});
test('native fallback keeps same value for narrow, large font, selected text and accessibility',()=>{
 for(const override of [{width:211},{font:33},{selection:{start:1,end:3}},{screenReader:true},{screenReader:null},{admitted:false},{value:'12x'},{length:4}])
  assert.equal(otpNativeLayout({...base,...override}).cells,false);
});
