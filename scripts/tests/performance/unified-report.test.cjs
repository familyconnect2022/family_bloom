'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{validateReport,coverage}=require('./unified-report.cjs');
const r={schemaVersion:1,caseId:'AW-T07-LOCAL',platform:'android',runtime:'android-portable-browser',fixtureId:'draft-local-v1',sourceSha:'a'.repeat(40),status:'PASS',assertions:{localVisible:true,localEditable:true,contentPreserved:true,noMutation:true,noPublishControl:true},metrics:{localReadyMs:123}};
test('fixture evidence never masquerades as APK E2E',()=>{assert(validateReport(r));assert.equal(coverage([r]).find(x=>x.caseId===r.caseId&&x.platform==='android').status,'UNVERIFIED');});
test('PASS requires every acceptance assertion and numeric metrics',()=>{assert.throws(()=>validateReport({...r,assertions:{localVisible:true}}));assert.throws(()=>validateReport({...r,metrics:{localReadyMs:-1}}));assert.throws(()=>validateReport({...r,metrics:{localReadyMs:'unknown'}}));assert(validateReport({...r,status:'BLOCKED',assertions:{},metrics:{localReadyMs:null}}));});
test('matching device runtime reports fail closed',()=>{const a={...r,runtime:'android-emulator'};assert.equal(coverage([a]).find(x=>x.caseId===r.caseId&&x.platform==='android').status,'PASS');assert.equal(coverage([a,{...a,status:'FAIL'}]).find(x=>x.caseId===r.caseId&&x.platform==='android').status,'FAIL');});
test('C10 synthetic evidence is not authenticated or measured device coverage',()=>{
 const c=require('./unified-cases.json').cases.find(v=>v.id==='AW-C10-READ');
 const x={schemaVersion:1,caseId:c.id,platform:'android',runtime:'android-portable-browser',fixtureId:'c10-synthetic',sourceSha:'a'.repeat(40),status:'PASS',assertions:Object.fromEntries(c.acceptance.map(v=>[v,true])),metrics:{firestoreBilledReads:null}};
 assert(validateReport(x));assert.equal(coverage([x]).find(v=>v.caseId===c.id&&v.platform==='android').status,'UNVERIFIED');
 assert(coverage([]).filter(v=>v.caseId.startsWith('AW-C10-')).every(v=>v.status==='UNVERIFIED'));
});
