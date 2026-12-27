const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=__dirname,read=name=>fs.readFileSync(path.join(root,name),'utf8');
const pkg=JSON.parse(read('package.json')),config=JSON.parse(read('app.json')).expo;
assert.equal(pkg.main,'index.js');assert.equal(config.android.package,'com.familybloom.android.bcs.test');assert(!config.android.googleServicesFile);
assert.deepEqual(Object.keys(pkg.dependencies).sort(),['expo','react','react-native','react-native-safe-area-context','react-native-svg']);
const entry=read('index.js');const imports=[...entry.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(m=>m[1]);
assert(imports.every(i=>['react','react-native','expo','react-native-safe-area-context','react-native-svg','./bcs-core.mjs','./bcs-fixtures.mjs','./bcs-live.mjs'].includes(i)));
assert(!/firebase|google-services|AuthProvider|NotificationService|expo-router/i.test(entry.replace(/\/\/[^\n]*/g,'')));
for(const p of ['bcs-core.mjs','bcs-fixtures.mjs','bcs-live.mjs']){const source=read(p);assert(!/from\s+['"](?:firebase|@react-native-firebase|\.\.\/)/.test(source));}
assert.equal(crypto.createHash('sha256').update(read('bcs-core.mjs')).digest('hex'),'874168f1d46eb776ebad4dd9dcff4d478d91804afd6378ff82fdf82407725552');
if(process.argv.includes('--parse')){const ts=require('typescript');const parsed=ts.createSourceFile('index.jsx',entry,ts.ScriptTarget.Latest,true,ts.ScriptKind.JSX);assert.deepEqual(parsed.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')),[]);}
console.log('BCS isolated no-login Android entry PASS');
