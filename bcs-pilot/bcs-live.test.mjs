import test from 'node:test';import assert from 'node:assert/strict';import {connect,parsePair} from './bcs-live.mjs';import {initial,fixture} from './bcs-fixtures.mjs';import {seal} from './bcs-core.mjs';
const pair={endpoint:'https://family-bloom-theme-test.vercel.app/api/bcs-read',token:'abc.def',expiresAt:Date.now()+60000};
test('pair exact shape and HTTPS',()=>{assert.deepEqual(parsePair(JSON.stringify(pair)),pair);assert.throws(()=>parsePair(JSON.stringify({...pair,endpoint:'http://test.example/api/bcs-read'})));assert.throws(()=>parsePair(JSON.stringify({...pair,endpoint:'https://family-bloom-theme-test.vercel.app/api/bcs-read?token=x'})));});
test('live acceptance and invalid revision preserves last good',async()=>{await new Promise((resolve,reject)=>{let n=0,updated=0;const stop=connect({pair,initial:initial(),interval:1,fetcher:async(_url,opts)=>{assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');return {ok:true,text:async()=>JSON.stringify(++n===1?seal(fixture('gold'),1):{revision:2,sha256:'bad',design:fixture()})}},onValue:v=>{updated++;assert.equal(v.revision,1);},onStatus:s=>{if(s==='stale'){stop();try{assert.equal(updated,1);resolve();}catch(e){reject(e);}}}});});});
test('unchanged revision uses conditional GET, no rerender on 304',async()=>{await new Promise((resolve,reject)=>{const base=initial();let calls=0;const stop=connect({pair,initial:base,interval:1,fetcher:async(_url,opts)=>{calls++;
 if(calls===1){assert.equal(opts.headers['If-None-Match'],undefined);return {ok:true,status:200,text:async()=>JSON.stringify(base)};}
 assert.equal(opts.headers['If-None-Match'],'"'+base.revision+'-'+base.sha256+'"');
 return {status:304,ok:false,text:async()=>{throw Error('304 must not have body')}};},
 onValue:()=>reject(Error('unchanged revision rendered')),onStatus:s=>{if(s==='ready'&&calls===1)return;stop();try{assert.equal(s,'ready');assert.equal(calls,2);resolve();}catch(e){reject(e);}}});});});
test('reject other hosts and expired codes',()=>{
 assert.throws(()=>parsePair(JSON.stringify({...pair,endpoint:'https://example.com/api/bcs-read'})));
 assert.throws(()=>parsePair(JSON.stringify({...pair,expiresAt:1})),/expired/);
});
test('uncorroborated 304 and service errors stay offline until full validation',async()=>{
 const events=[],headers=[];
 await new Promise(resolve=>{
 const stop=connect({pair,initial:initial(),interval:1,fetcher:async(url,o)=>{
  headers.push(o.headers['If-None-Match']);
  return [{status:304},{status:503},{ok:true,text:async()=>JSON.stringify(initial())}][headers.length-1];
 },onValue:()=>assert.fail(),onStatus:(s,r)=>{events.push([s,r]);if(events.length===3){stop();resolve();}}});
 });
 assert.deepEqual(headers,[undefined,undefined,undefined]);
 assert.deepEqual(events,[['stale','http 304'],['stale','http 503'],['ready',undefined]]);
});
test('denied capability stops transport and never emits a design',async()=>{await new Promise((resolve,reject)=>{connect({pair,initial:initial(),fetcher:async()=>({status:401,ok:false}),onValue:()=>reject(Error('unauthorized render')),onStatus:s=>{try{assert.equal(s,'denied');resolve();}catch(e){reject(e);}}});});});

