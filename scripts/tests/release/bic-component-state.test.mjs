import assert from 'node:assert/strict';
import test from 'node:test';
import {buttonState,inputIssue,inputState,cardState} from '../../../src/theme/bic-v1/component-state.ts';
test('button lock dominates all transient states and suppresses action',()=>{
 for(const disabled of [false,true])for(const busy of [false,true]) {
  const s=buttonState({disabled,busy,focused:true,pressed:true,hovered:true});
  assert.equal(s.canPress,!disabled&&!busy);assert.equal(s.focused,s.canPress);assert.equal(s.pressed,s.canPress);assert.equal(s.hovered,s.canPress);
 }
});
test('input validity rules: optional empty, mandatory, bounds and invalid configuration',()=>{
 assert.equal(inputIssue('',{minLength:2}),null);
 assert.equal(inputIssue('',{required:true}),'required');
 assert.equal(inputIssue('a',{minLength:2}),'minLength');
 assert.equal(inputIssue('001',{minLength:2,maxLength:3}),null);
 assert.equal(inputIssue('abcd',{maxLength:3}),'maxLength');
 for(const rules of [{minLength:-1},{maxLength:NaN},{minLength:3,maxLength:2},{maxLength:1.5}])assert.equal(inputIssue('abc',rules),'invalidRules');
});
test('input controlled lock, empty, touch and dirty independent of external errors',()=>{
 for(const disabled of [false,true])for(const busy of [false,true])for(const editable of [false,true]){
 const s=inputState('001',{disabled,busy,editable,focused:true,pressed:true,touched:true,dirty:true,error:true},{required:true});
 assert.equal(s.editable,!disabled&&!busy&&editable);assert.equal(s.canClear,s.editable);assert.equal(s.pressed,s.editable);
 assert.equal(s.focused,!disabled&&!busy);assert.equal(s.valid,true);assert.equal(s.error,true);assert.equal(s.touched,true);assert.equal(s.dirty,true);
 assert(!JSON.stringify(s).includes('001'));
 }
 assert.equal(inputState('').empty,true);assert.equal(inputState('').canClear,false);
});
test('card states preserve trusted flags and deterministic priority',()=>{
 for(const loading of [false,true])for(const error of [false,true])for(const empty of [false,true])for(const selected of [false,true]){
 const s=cardState({loading,error,empty,selected});assert.deepEqual(s,{loading,error,empty,selected,phase:loading?'loading':error?'error':empty?'empty':'ready'});
 }
});
