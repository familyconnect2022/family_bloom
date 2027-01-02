import assert from 'node:assert/strict';
import test from 'node:test';
import {openNativeAppearance,resolveNativeAppearance} from '../../../src/theme/bic-v1/native-appearance.mjs';
import {makeTemplate} from '../../../src/theme/bic-v1/local-default.mjs';
import {makeStarterVisualSeed} from '../../../src/theme/bic-v1/starter-visual-seed.mjs';
import * as compiler from '../../../bcs-pilot/v3/bcs-core-v3.mjs';
import * as registry from '../../../bcs-pilot/v3/bcs-registry-v3.mjs';
import {getBloomColors} from '../../../src/theme/palette.ts';
import {normalizeNativePaint} from '../../../src/theme/bic-v1/appearance-projection.mjs';
const cases=[['button.primary','Button',{title:'native'}],['button.secondary','Button',{title:'native'}],['button.ghost','Button',{title:'native'}],['input.outlined','TextInput',{input:'native'}],['card.standard','Card',{body:'native'}],['input.android.otp','OTPInput',{input:'native',cellDisplay:'native'}]];
for(const palette of ['rose','garden','heritage','midnight'])for(const mode of ['light','dark'])test(palette+' '+mode+' base native session same canonical compiler',()=>{
 const phase='signed-out',selection={palette,mode};
 const session=openNativeAppearance({phase,selection,systemMode:mode});assert(session);
 const d=compiler.prepareTheme(makeStarterVisualSeed(makeTemplate(registry,getBloomColors,palette)));
 for(const [cid,family,nativeSlots] of cases){
  for(const states of [[],registry.BY_CID[cid].states.filter(x=>x!=='default')]){
   const p=resolveNativeAppearance({phase,session,cid,family,states,nativeSlots});
   assert.deepEqual(p.style,normalizeNativePaint(d.compile(cid,mode,states).style));
   assert.equal(resolveNativeAppearance({phase:'authenticated',session,cid,family,states,nativeSlots}),null);
  }
 }
 selection.palette='rose';assert.equal(session.id,palette);
 assert.equal(resolveNativeAppearance({phase,session,cid:'input.outlined',family:'TextInput',nativeSlots:{}}),null);
 assert.equal(resolveNativeAppearance({phase,session,cid:'input.android.otp',family:'OTPInput',nativeSlots:{input:'native'}}),null);
 assert.equal(resolveNativeAppearance({phase,session:{...session},cid:'input.outlined',family:'TextInput',nativeSlots:{input:'native'}}),null);
});
