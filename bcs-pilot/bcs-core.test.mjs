import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {sha256,canonical,seal,accept,plan,patch,validateDesign} from './bcs-core.mjs';import {fixture,initial} from './bcs-fixtures.mjs';
test('portable SHA matches Node',()=>{for(const s of ['','abc','Xin chào 🌸',canonical(fixture('gold'))])assert.equal(sha256(s),createHash('sha256').update(s).digest('hex'));});
test('same semantic button, tree 3→4→2, monotonic rollback',()=>{let s=initial();assert.equal(plan(s).nodeCount,3);s=accept(s,patch(s,{baseRevision:0,design:fixture('gold')}));assert.equal(plan(s).nodeCount,4);s=accept(s,patch(s,{baseRevision:1,design:fixture('olive')}));assert.equal(plan(s).nodeCount,2);s=accept(s,patch(s,{baseRevision:2,design:fixture()}));assert.equal(plan(s).nodeCount,3);assert.equal(s.revision,3);});
test('tampering, stale, conflict, wrong lease leave old unchanged',()=>{let s=seal(fixture(),1);assert.throws(()=>accept(s,{...seal(fixture('gold'),2),sha256:'bad'}));assert.throws(()=>accept(s,initial()));assert.throws(()=>accept(s,seal(fixture('gold'),1)));assert.throws(()=>patch(s,{baseRevision:0,design:fixture()}));assert.equal(plan(s).nodeCount,3);});
test('unknown primitive, missing binding, asset and capability rejected',()=>{for(const change of [d=>d.components['button.primary'].tree.children[0].type='script',d=>d.components['button.primary'].tree.children.pop(),d=>d.assets={},d=>d.classes.primary.background='url(https://evil.test)',d=>d.components['button.primary'].tree.children.push({id:'title',type:'title'}),d=>d.components['button.primary'].onPress='write']){const d=fixture();change(d);assert.throws(()=>validateDesign(d));}});
test('registry can add independent button variants',()=>{let d=fixture();d.components['button.custom']=structuredClone(d.components['button.primary']);assert.equal(plan(seal(d,1),'button.custom').nodeCount,3);});

import {royal} from './bcs-fixtures.mjs';
import {visualTree} from './bcs-core.mjs';
test('v2 class inheritance, state/mode and responsive vector instructions',()=>{
 const d=royal(),s=seal(d,1),p=plan(s,'button.primary','dark',['pressed']);
 assert.equal(p.style.foreground,'#FFF4E1');assert.equal(p.style.scale,.98);assert.equal(p.layers.length,2);
 for(const w of [120,240,360]){const v=visualTree(p,w,56);assert.equal(v.attrs.width,w);assert.equal(v.children.length,3);assert.match(JSON.stringify(v),/linearGradient/);}
});
test('v1→v2→v1 monotonic restore',()=>{let s=initial();s=accept(s,seal(royal(),1));assert.equal(s.design.schemaVersion,2);s=accept(s,seal(fixture('olive'),2));assert.equal(plan(s).nodeCount,2);});
test('v2 groups, mask, pattern, nine-slice, transforms and vector paths',()=>{
 const d=royal(),asset=Object.keys(d.assets)[0],r=d.classes.velvet.regions;
 r.accent=[{id:'group',type:'group',box:[0,0,100,100],mask:{type:'ellipse'},children:[
 {id:'tile',type:'pattern',asset,tile:[16,16],opacity:.2},
 {id:'slice',type:'nine-slice',asset,slice:[25,25,25,25],cornerScale:1,edge:'stretch',center:false},
 {id:'curve',type:'shape',geometry:{type:'path',commands:[['M',0,0],['Q',50,100,100,0],['Z']]},fill:'#FFFFFF',transform:{rotate:5},opacity:.1}
 ]}];const p=plan(seal(d,1));let v=visualTree(p,360,56);let str=JSON.stringify(v);assert.match(str,/clipPath/);assert.match(str,/data:image\/png/);assert.match(str,/Q /);
});
test('v2 rejects cycles, unknown properties, executable paths and invalid geometry',()=>{
 for(const mutate of [
 d=>d.classes.velvet.extends=['royal.frame'],
 d=>d.classes.velvet.style.onPress='write',
 d=>d.classes.velvet.regions.surface[0].fill='url(https://bad)',
 d=>d.classes.velvet.regions.surface[0].geometry={type:'path',commands:[['M',0,0],['script']]},
 d=>d.classes.velvet.regions.surface[0].box=[90,0,20,30],
 d=>d.components['button.primary'].tree.children.push({id:'fake',type:'title'}),
 d=>d.classes.velvet.regions.surface[0].geometry.corner=100
 ]){const d=royal();mutate(d);assert.throws(()=>validateDesign(d));}
});
import {upgradeDesign,mergeDesign} from './bcs-core.mjs';
test('scoped import merges new CID, rejects shared-class replacement',()=>{
 const base=upgradeDesign(fixture());const next=royal();next.components['button.new']=next.components['button.primary'];delete next.components['button.primary'];
 const merged=mergeDesign(base,next,'button.new');assert.deepEqual(merged.components['button.primary'],base.components['button.primary']);assert.ok(merged.components['button.new']);
 next.classes.primary={style:{background:'#010101'}};assert.throws(()=>mergeDesign(base,next,'button.new'),/class collision/);
});
test('native slots are typed and unique, no action or function',()=>{
 const d=royal(),tree=d.components['button.primary'].tree;tree.children=[{id:'title',type:'slot',name:'title'},{id:'icon',type:'slot',name:'icon'},{id:'loading',type:'slot',name:'loading'}];
 assert.deepEqual(plan(seal(d,1)).nodes.map(n=>n.type),['title','icon','loading']);
 tree.children.push({id:'action',type:'slot',name:'onPress'});assert.throws(()=>validateDesign(d));
});
test('separate classes compose nodes in the same region, mode replaces own list',()=>{
 const d=royal();d.classes['royal.frame'].regions.surface=[{id:'extra',type:'shape',geometry:{type:'rect'},fill:'none'}];
 const p=plan(seal(d,1));assert.equal(p.layers.filter(n=>n.region==='surface').length,2);
 d.classes['royal.frame'].modes.dark.regions={surface:[]};assert.equal(plan(seal(d,1),'button.primary','dark').layers.filter(n=>n.region==='surface').length,1);
});
import {qualityReport} from './bcs-core.mjs';
test('contrast report identifies low contrast without claiming pixel certification',()=>{
 const d=royal(),s=seal(d,1);assert(qualityReport(s).checks.every(x=>!x.warning));assert(qualityReport(s).needsPixelReview);
 d.classes.velvet.style.foreground='#45101A';assert(qualityReport(seal(d,1)).checks.some(x=>x.warning));
});
