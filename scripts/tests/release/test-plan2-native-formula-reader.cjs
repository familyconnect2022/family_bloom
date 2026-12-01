'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const ts=require('../../vendor/typescript');
const source=read('src/features/study/StudyMathParser.ts'),moduleValue={exports:{}};
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
vm.runInNewContext('(function(module,exports){'+compiled+'})')(moduleValue,moduleValue.exports);
const {parseStudyMath,studyMathPlain}=moduleValue.exports;
const list=n=>n.kind==='row'?n.children:[n];
test('Plan 2 native reader parses canonical vector products without altering source',()=>{
 for(const [op,glyph] of [['cdot','·'],['times','×']]){
  const tex='\\vec{a}\\'+op+'\\vec{b}',nodes=list(parseStudyMath(tex));
  assert.equal(nodes.length,3);assert.equal(nodes[0].kind,'accent');assert.equal(nodes[0].symbol,'→');assert.equal(studyMathPlain(nodes[0].body),'a');
  assert.equal(studyMathPlain(nodes[1]),glyph);assert.equal(nodes[2].kind,'accent');assert.equal(studyMathPlain(nodes[2].body),'b');
 }
});
test('Plan 2 native reader supports aligned systems, cases and overset chemistry',()=>{
 for(const style of ['pmatrix','aligned','cases']){
  const ast=parseStudyMath('\\begin{'+style+'}x&1\\\\y&2\\end{'+style+'}');
  assert.equal(ast.kind,'matrix');assert.equal(ast.style,style);assert.equal(ast.rows.length,2);assert.equal(ast.rows[0].length,2);
 }
 const heat=parseStudyMath('\\overset{\\Delta}{\\rightarrow}');assert.equal(heat.kind,'accent');assert.equal(heat.symbol,'Δ');assert.equal(studyMathPlain(heat.body),'→');
 for(const [cmd,glyph] of [['hbar','ℏ'],['Omega','Ω'],['epsilon','ε']])assert.equal(studyMathPlain(parseStudyMath('\\'+cmd)),glyph);
});
test('Plan 2 native rendering uses an independent scaled vector rail and correct system delimiters',()=>{
 const renderer=read('src/features/study/StudyFormula.tsx');
 assert(renderer.includes('paddingTop:rail'));assert(renderer.includes("position:'absolute',top:0"));
 assert(renderer.includes('vectorRow&&part.kind'));assert(renderer.includes("node.style==='cases'?'{':'['"));
 assert(renderer.includes("['bmatrix','pmatrix'].includes(node.style)"));
});
