'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '../..');
const baseline = '4beb5d9d2ebb619cd33cf3b50ce88950836b9bf5';
const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8', stdio:['ignore','pipe','pipe']});
const sharedTokens = fs.readFileSync(path.join(root,'src/theme/bloomUiTokens.ts'),'utf8').replace(/\r\n/g,'\n');
assert.equal(createHash('sha256').update(sharedTokens).digest('hex'),
 'a8fee2b0d33ce02b972349b1826ef7eadd2745015c08eb3838749d4d015939c1',
 'Android must mirror Web src/theme/webUiMetrics.ts. Update the two Bloom UI Gates together.');

const dimensions=/^(?:padding(?:Horizontal|Vertical|Top|Right|Bottom|Left|Start|End)?|margin(?:Horizontal|Vertical|Top|Right|Bottom|Left|Start|End)?|gap|rowGap|columnGap|fontSize|lineHeight|borderRadius|border(?:Top|Bottom)(?:Left|Right)Radius)$/;
const colors=/^(?:color|backgroundColor|border(?:Top|Right|Bottom|Left)?Color|shadowColor|outlineColor|placeholderTextColor|tintColor|fill|stroke)$/;
const colorLiteral=v=>!['transparent','inherit','currentcolor','none','unset','initial'].includes(v.toLowerCase())&&/^(?:#(?:[0-9a-f]{3,8})|(?:rgba?|hsla?)\(|[a-z]+$)/i.test(v);
function scan(file,source){
 const result=new Map();
 const add=(key,value)=>{const id=key+'='+value;result.set(id,(result.get(id)||0)+1);};
 {
  const sf=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const literal=(key,n,kind)=>{
   if(!n)return;
   if(ts.isParenthesizedExpression(n)){literal(key,n.expression,kind);return;}
   if(ts.isConditionalExpression(n)){literal(key,n.whenTrue,kind);literal(key,n.whenFalse,kind);return;}
   if(kind==='size'&&(ts.isNumericLiteral(n)||ts.isPrefixUnaryExpression(n)&&ts.isNumericLiteral(n.operand))){const v=Number(n.getText(sf));if(v!==0)add(key,String(v));}
   if((ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))&&kind==='size'&&/^-?\d+(?:\.\d+)?(?:px|rem|em)$/.test(n.text)&&parseFloat(n.text)!==0)add(key,n.text);
   if((ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))&&kind==='color'&&colorLiteral(n.text))add(key,n.text);
   if((ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))&&kind==='font')add(key,n.text);
  };
  const check=(key,n)=>{if(dimensions.test(key))literal(key,n,'size');else if(colors.test(key))literal(key,n,'color');else if(key==='fontFamily')literal(key,n,'font');};
  function visit(n){
   if(ts.isPropertyAssignment(n)&&(ts.isIdentifier(n.name)||ts.isStringLiteral(n.name)))check(n.name.text,n.initializer);
   if(ts.isJsxAttribute(n)&&ts.isIdentifier(n.name)&&n.initializer){const v=ts.isJsxExpression(n.initializer)?n.initializer.expression:n.initializer;check(n.name.text,v);}
   ts.forEachChild(n,visit);
  }
  visit(sf);
 }
 return result;
}

assert.equal(scan('example.tsx', 'const a={padding:WEB_SPACE.md,color:colors.primary};').size,0);
assert.equal(scan('example.tsx', 'const a={padding:7,color:ok?"#abc":colors.primary};').size,2);
try {
  git('cat-file','-e',baseline+'^{commit}');
} catch {
  throw new Error('Bloom UI Gate requires the Android baseline commit. Fetch full Git history.');
}
const tracked = git('diff','--no-renames','--name-only','-z',baseline,'--','src').split('\0');
const untracked = git('ls-files','--others','--exclude-standard','-z','--','src').split('\0');
const files = new Set([...tracked,...untracked].filter(file => /\.(?:tsx|jsx)$/.test(file)));
const findings = [];
for (const file of files) {
  const absolute = path.join(root,file);
  if (!fs.existsSync(absolute)) continue;
  let original = '';
  try {
    original = git('show',baseline+':'+file);
  } catch (error) {
    if (!/does not exist|exists on disk|not in/i.test(String(error.stderr))) throw error;
  }
  const before = scan(file,original);
  for (const [finding,count] of scan(file,fs.readFileSync(absolute,'utf8'))) {
    const added = count - (before.get(finding) ?? 0);
    if (added > 0) findings.push(file+': '+finding+' (+'+added+')');
  }
}
assert.deepEqual(findings,[], 'Use shared Bloom spacing, typography and Theme tokens.');
console.log('[BLOOM UI PASS] Android token parity and new native UI literals');
