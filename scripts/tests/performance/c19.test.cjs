'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.existsSync('ANDROID_SOURCE_MANIFEST.json')?'src/features/learning':'src/learning';
const load=p=>require(path.resolve(p));
const {createPairReader}=load(root+'/articlePairReader.cjs');
const bodies=['a','b','c'].map(id=>({articleId:'a'.repeat(64),action:'readArticleMedia',assetId:id.repeat(64),expectedArticleRevision:3}));
test('C19 reader sends leading image immediately and shares one verified batch per pair',async()=>{
 const calls=[];
 const read=createPairReader(async b=>{calls.push(b);return b.assetIds?{images:b.assetIds.map(assetId=>({assetId}))}:b;},()=>true);
 const pending=bodies.map(b=>read(b,1));assert.equal(calls[0],bodies[0]);
 assert.deepEqual((await Promise.all(pending)).map(x=>x.assetId),bodies.map(x=>x.assetId));
 assert.equal(calls.length,2);assert.equal(calls[1].action,'readArticleMediaBatch');assert.equal(calls[1].expectedArticleRevision,3);assert(!('assetId' in calls[1]));
});
test('C19 no fallback on denial, malformed reply or stale scope',async()=>{
 for(const mode of ['denied','invalid','stale','ARTICLE_MEDIA_BATCH_TOO_LARGE','ARTICLE_MEDIA_BATCH_DISABLED']){
  let valid=true,calls=0;
  const read=createPairReader(async b=>{calls++;if(!b.assetIds)return b;
   if(mode==='stale')valid=false;
   if(mode==='invalid')return {images:[]};
   throw Object.assign(Error(mode),{code:mode==='stale'?'ARTICLE_MEDIA_BATCH_TOO_LARGE':mode});
  },()=>valid);
  const results=await Promise.allSettled(bodies.map(b=>read(b,0)));
  const split=mode.startsWith('ARTICLE_');
  assert.equal(calls,split?4:2);assert.deepEqual(results.slice(1).map(r=>r.status),Array(2).fill(split?'fulfilled':'rejected'));
 }
});
test('C19 scope-bound outbox survives process exit and offline transport, deduplicates lost ACK',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bloom19-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.resolve(root.includes('features')?'src/services/performance/commentOutbox.cjs':'src/performance/commentOutbox.cjs');
 const script=`
 const fs=require('node:fs'),{createCommentOutbox,dispatchCommentIntent}=require(process.argv[1]);
 const store={read:k=>fs.existsSync('journal')?JSON.parse(fs.readFileSync('journal')):null,update(k,fn){fs.writeFileSync('journal',JSON.stringify(fn(this.read(k))))}};
 const o=createCommentOutbox(store,{uid:'fixture',familyId:'house',postId:'post'});
 const intent={id:'fixture_comment_19',text:'fixture',createdAt:1};
 (async()=>{
 if(process.argv[2]==='offline'){
  try{await dispatchCommentIntent(o,intent,async()=>{await fetch('http://127.0.0.1:'+process.argv[3]);},()=>true);throw Error('unexpected ACK');}
  catch(e){if(e.cause?.code!=='ECONNREFUSED')throw e;}
 }else{
  const [row]=await o.restore();if(row?.id!==intent.id)throw Error('missing row');
  await dispatchCommentIntent(o,row,async()=>{const r=await fetch('http://127.0.0.1:'+process.argv[3],{method:'POST',body:row.id});if(!r.ok)throw Error('denied');},()=>true).catch(e=>{if(process.argv[2]!=='lost'||!e.cause)throw e;});
 }
 process.stdout.write(String((await o.restore()).length));
 })().catch(e=>{console.error(e);process.exitCode=1;});`;
 const server=require('node:http').createServer(),ids=new Set();let attempts=0;
 server.on('request',(req,res)=>{let id='';req.on('data',b=>id+=b);req.on('end',()=>{ids.add(id);if(++attempts===1)res.destroy();else res.end('ok');});});
 const listen=port=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 await listen(0);const port=server.address().port;await new Promise(r=>server.close(r));
 const run=async mode=>(await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,['-e',script,file,mode,String(port)],{cwd:dir,timeout:10000})).stdout.trim();
 assert.equal(await run('offline'),'1');
 await listen(port);t.after(()=>server.close());
 assert.equal(await run('lost'),'1');assert.equal(await run('online'),'0');
 assert.equal(attempts,2);assert.equal(ids.size,1);assert(ids.has('fixture_comment_19'));
});
test('C19 binary frame order, bounds and native fallback encoding',async()=>{
 const {readArticleBatch}=load('src/media/nativeBatch.cjs'),{toDataUrl}=load('src/media/nativeArticleBinary.cjs');
 const ids=bodies.slice(0,2).map(b=>b.assetId);
 const manifest=Buffer.from(JSON.stringify({v:1,images:ids.map(assetId=>({assetId,bytes:1,contentType:'image/jpeg'}))}));
 const header=Buffer.alloc(4);header.writeUInt32BE(manifest.length);
 const frame=Buffer.concat([header,manifest,Buffer.from([1,2])]);
 const {value}=await readArticleBatch(new Response(frame),ids);assert.deepEqual(value.images.map(i=>i.imageBytes.data[0]),[1,2]);
 await assert.rejects(readArticleBatch(new Response(frame),ids.slice().reverse()));
 await assert.rejects(readArticleBatch(new Response(frame.slice(0,-1)),ids));
 for(const n of [1,2,3,6143,6144,6145,2097152]){
  const data=new Uint8Array(require('node:crypto').randomBytes(n));data.toBase64=undefined;
  assert.equal(toDataUrl({format:'jpeg',data}),'data:image/jpeg;base64,'+Buffer.from(data).toString('base64'));
 }
});
test('C19 scheduler coalesces the first three misses and reuses the result',async()=>{
 const {createArticleReaderCache}=load(root+'/articleReaderCache.cjs');
 const calls=[],saved=[];
 const image=assetId=>({assetId,imageBytes:{format:'jpeg',data:Uint8Array.of(1,2,3)},blob:new Blob(['abc'],{type:'image/jpeg'})});
 const reader=createArticleReaderCache(async b=>{
  calls.push(b.action);
  return b.assetIds?{images:b.assetIds.map(image)}:image(b.assetId);
 },bodies[0].articleId,3,{limit:3,preferBlob:true,warm:{pairReads:true,valid:()=>true,get(){},getBinary(){},put:id=>saved.push(id)}});
 await Promise.all(bodies.map(b=>reader(b.assetId)));
 await reader(bodies[1].assetId);
 assert.deepEqual(calls,['readArticleMedia','readArticleMediaBatch']);
 assert.equal(saved.length,3);
 reader.close();
 await assert.rejects(reader(bodies[1].assetId),/READER_SCOPE_CHANGED/);
});
