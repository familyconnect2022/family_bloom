import assert from 'node:assert/strict';
import test from 'node:test';
import * as compiler from '../../../bcs-pilot/v3/bcs-core-v3.mjs';
import * as registry from '../../../bcs-pilot/v3/bcs-registry-v3.mjs';
import {getBloomColors} from '../../../src/theme/palette.ts';
import {makeTemplate,validateLocalBundle} from '../../../src/theme/bic-v1/local-default.mjs';
import {makeStarterVisualSeed} from '../../../src/theme/bic-v1/starter-visual-seed.mjs';
import {projectFrame,projectInputFrame,projectInputEditor,projectTypography,supportsSlotTypography} from '../../../src/theme/bic-v1/appearance-projection.mjs';
test('two data-only designs project native frame and slot typography with mode/state',()=>{
 for(const id of ['rose','garden']){
  const d=makeStarterVisualSeed(makeTemplate(registry,getBloomColors,id));
  const input=d.classes['input.outlined'];
  input.style={...input.style,padding:8,paddingLeft:20,paddingTop:3,radius:id==='rose'?12:24,background:'none',iconColor:'#123456'};
  input.slotStyles={label:{fontSize:12},input:{fontSize:18},helper:{fontWeight:'600'},error:{fontRole:'editorial-italic'}};
  input.modes={...input.modes,dark:{slotStyles:{input:{fontSize:20}}}};
  input.states.focus.slotStyles={input:{fontWeight:'700'}};
  d.classes['button.primary'].slotStyles={title:{fontSize:19}};
  const stage=validateLocalBundle(compiler,d,id);
  for(const mode of ['light','dark']){
   const p=stage.prepared.compile('input.outlined',mode,[]),pf=projectFrame(p.style),outer=projectInputFrame(p.style),editor=projectInputEditor(p.style,p.slotStyles);
   assert.equal(pf.backgroundColor,'transparent');assert.equal(pf.borderRadius,id==='rose'?12:24);assert.equal(outer.paddingLeft,20);assert(!('paddingTop' in outer));assert.equal(editor.paddingTop,3);
   assert.equal(editor.fontSize,mode==='dark'?20:18);assert.equal(projectTypography(p.style,p.slotStyles,'label').fontSize,12);
   assert.equal(projectTypography(p.style,p.slotStyles,'helper').fontWeight,'600');assert.equal(projectTypography(p.style,p.slotStyles,'error').fontRole,'editorial-italic');
   const active=stage.prepared.compile('input.outlined',mode,['focus']);assert.equal(projectInputEditor(active.style,active.slotStyles).fontWeight,'700');
   const button=stage.prepared.compile('button.primary',mode,[]);assert.equal(projectTypography(button.style,button.slotStyles,'title').fontSize,19);
  }
 }
});
test('slot coverage narrow, no pretend support for arbitrary React children; new registry keys rejected',()=>{
 assert(supportsSlotTypography('input.outlined',{label:{fontSize:18}}));
 assert(!supportsSlotTypography('card.standard',{body:{fontSize:18}}));
 assert(!supportsSlotTypography('button.icon',{title:{fontSize:18}}));
 const d=makeStarterVisualSeed(makeTemplate(registry,getBloomColors,'rose'));
 d.classes['card.standard'].slotStyles={body:{fontSize:20}};
 assert.throws(()=>validateLocalBundle(compiler,d,'rose'),/unsupported F01 slot style/);
 delete d.classes['card.standard'].slotStyles;d.classes['card.standard'].style.borderWidth=2;
 assert.throws(()=>compiler.prepareTheme(d),/unsupported style/);
});
