'use strict';
const assert=require('node:assert/strict'),catalogue=require('./unified-cases.json');
function validateReport(r){
 assert(r&&r.schemaVersion===catalogue.report.schemaVersion);
 const c=catalogue.cases.find(c=>c.id===r.caseId);assert(c,'unknown case');
 assert(c.platforms.includes(r.platform),'platform');
 assert(catalogue.report.runtimes.includes(r.runtime),'runtime');
 assert(catalogue.report.statuses.includes(r.status),'status');
 assert(r.sourceSha===null||/^[a-f0-9]{40}$/.test(r.sourceSha),'source SHA');
 assert(typeof r.fixtureId==='string'&&/^[a-z0-9-]{1,64}$/.test(r.fixtureId),'fixture');
 if(c.fixtureId)assert.equal(r.fixtureId,c.fixtureId);
 assert(r.assertions&&typeof r.assertions==='object'&&!Array.isArray(r.assertions));
 for(const [k,v] of Object.entries(r.assertions)){assert(c.acceptance.includes(k),'unknown assertion');assert(typeof v==='boolean');}
 if(r.status==='PASS')for(const key of c.acceptance)assert.equal(r.assertions[key],true,'missing assertion '+key);
 assert(r.metrics&&typeof r.metrics==='object'&&!Array.isArray(r.metrics));
 for(const [k,v] of Object.entries(r.metrics)){assert(/^[a-zA-Z][a-zA-Z0-9]{0,63}$/.test(k));assert(v===null||typeof v==='number'&&Number.isFinite(v)&&v>=0);}
 return true;
}
function coverage(reports){
 reports.forEach(validateReport);
 return catalogue.cases.flatMap(c=>c.platforms.map(platform=>{
  const candidates=reports.filter(r=>r.caseId===c.id&&r.platform===platform);
  const matching=candidates.filter(r=>c.requiredRuntime?c.requiredRuntime.includes(r.runtime):['web-app','android-emulator','android-device','cross-authenticated'].includes(r.runtime));
  return {caseId:c.id,platform,status:matching.some(r=>r.status==='FAIL')?'FAIL':matching.some(r=>r.status==='PASS')?'PASS':matching.some(r=>r.status==='BLOCKED')?'BLOCKED':'UNVERIFIED',fixtureEvidence:candidates.length};
 }));
}
module.exports={validateReport,coverage};
