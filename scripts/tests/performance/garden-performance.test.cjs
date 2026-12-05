'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks'),fs=require('node:fs');
const {createPerformanceRows}=require('../../../src/features/learning/performanceGarden.cjs');
assert.equal(fs.readFileSync(require.resolve('./garden-fixture.cjs'),'utf8'),fs.readFileSync(require.resolve('../../../src/features/learning/performanceGarden.cjs'),'utf8'),'native fixture must match shared test copy');
const {categoryGroups,categoryMatches}=require('../../../src/features/learning/articleCategories.cjs');
const {matchesArticleSearch}=require('../../../src/features/learning/articleSearch.cjs');
const {PAGE_SIZE,normalize,setArticleCatalogScope,getCatalogFeed,startStats,loadCatalogPage,loadCatalogCover,cachedPage,invalidateArticleCatalog}=require('../../../src/features/learning/articleCatalogSession.cjs');
const {defaultGraph,validGraph}=require('../../../src/features/learning/familyDocument/graphCore.cjs');
const {readPage,mergeRows}=require('../../../src/features/learning/familyDocument/draftCatalogue.cjs');
const uid='perf-fixture-user',fid='perf-fixture-house';
const valid=a=>!!a&&/^[a-f0-9]{64}$/.test(a.articleId)&&a.articleRevision===1;
const image='data:image/png;base64,AAAA';
function report(data){const line=JSON.stringify(data);console.log('[GARDEN_PERF] '+line);if(process.env.GARDEN_PERF_REPORT)fs.appendFileSync(process.env.GARDEN_PERF_REPORT,line+'\n');}
for(const count of [100,150,200])test('native catalog and draft cache '+count,async()=>{
 const t=performance.now(),rows=createPerformanceRows(count,categoryGroups);
 assert.equal(rows.length,count);assert.equal(new Set(rows.map(r=>r.categoryId)).size,36);assert.equal(new Set(rows.map(r=>r.draftId)).size,count);
 assert.deepEqual(rows,createPerformanceRows(count,categoryGroups));assert.throws(()=>createPerformanceRows(99,categoryGroups),/UNSUPPORTED/);
 assert.ok(rows.some(r=>r.albumSize>1&&r.coverMediaId));
 assert.deepEqual(new Set(rows.map(r=>r.formula).filter(Boolean)),new Set(['math','physics','chemistry']));
 assert.ok(rows.some(r=>r.graph)&&validGraph(defaultGraph()));
 const articles=rows.filter(r=>r.published).map(r=>({...r,articleRevision:1,draftRevision:1,publishedAt:1700000000000+r.n*60000,visible:true,communityShared:r.n%2===0,ownerUid:uid,authorName:'Đặng Ánh'}));
 const drafts=rows.filter(r=>!r.published).map(r=>({kind:'learning',draftId:r.draftId,revision:1,revisionPointer:r.draftId,updatedAt:1700000000000+r.n*60000,title:r.title}));
 let calls=0,coverCalls=0,draftCalls=0;
 const request=async b=>{
  if(b.action==='readArticleMedia'||b.action==='readCommunityArticleMedia'){coverCalls++;return {dataUrl:image};}
  if(b.action==='list'){draftCalls++;const offset=b.cursor?drafts.findIndex(d=>d.draftId===b.cursor)+1:0;const page=drafts.slice(offset,offset+15);return {drafts:page,cursor:offset+page.length<drafts.length?page.at(-1).draftId:null};}
  assert(['searchArticles','searchCommunityArticles'].includes(b.action));calls++;assert.equal(b.limit,PAGE_SIZE);
  const result=articles.filter(a=>(b.action!=='searchCommunityArticles'||a.communityShared)&&categoryMatches(a.categoryId,b.category)&&matchesArticleSearch(a,b.query));
  const offset=b.cursor?result.findIndex(a=>a.articleId===b.cursor)+1:0;
  const page=result.slice(offset,offset+PAGE_SIZE);
  return {articles:page,cursor:offset+page.length<result.length?page.at(-1).articleId:null};
 };
 setArticleCatalogScope(uid,fid,String(count));
 try{
  const house=getCatalogFeed(uid,fid,'family'),community=getCatalogFeed(uid,fid,'community');
  async function all(f){let p=await loadCatalogPage(f,'all','',request,valid);while(p.cursor)p=await loadCatalogPage(f,'all','',request,valid,p.cursor);return p;}
  const [h,c]=await Promise.all([all(house),all(community)]);
  assert.equal(h.rows.length,articles.length);assert.equal(c.rows.length,articles.filter(a=>a.communityShared).length);
  assert.equal(new Set(h.rows.map(a=>a.articleId)).size,h.rows.length);
  const before=calls,tabStart=performance.now();
  for(let i=0;i<12;i++){assert.strictEqual(await loadCatalogPage(house,'all','',request,valid),h);assert.strictEqual(await loadCatalogPage(community,'all','',request,valid),c);}
  const tabMs=performance.now()-tabStart;assert.equal(calls,before);
  const searchStart=performance.now(),q=normalize('Đặng Ánh');
  const [first,repeat]=await Promise.all([loadCatalogPage(house,'all',q,request,valid),loadCatalogPage(house,'all',q,request,valid)]);
  assert.strictEqual(first,repeat);assert.equal(calls,before+1);assert.equal(first.rows.length,Math.min(articles.length,PAGE_SIZE));
  const searchMs=performance.now()-searchStart;
  const empty=await loadCatalogPage(house,'all','test khong ton tai 92736',request,valid);assert.equal(empty.rows.length,0);
  const cover=articles.find(a=>a.coverMediaId);await Promise.all([loadCatalogCover(house,cover,request),loadCatalogCover(house,cover,request)]);await loadCatalogCover(house,cover,request);assert.equal(coverCalls,1);
  let dr=[],cursor=null;do{const p=await readPage(request,'learning',false,cursor);dr=mergeRows(dr,p.rows);cursor=p.cursor;}while(cursor);
  assert.equal(dr.length,drafts.length);assert.equal(mergeRows(dr,dr).length,drafts.length);
  invalidateArticleCatalog();assert.equal(cachedPage(house,'all',''),null);
  setArticleCatalogScope(uid,'other',String(count));assert.equal(cachedPage(house,'all',''),null);assert.equal(getCatalogFeed(uid,fid,'family'),null);
  await assert.rejects(loadCatalogPage(house,'all','',request,valid),/CATALOG_SCOPE_CHANGED/);
  report({platform:'android-node',count,published:articles.length,drafts:drafts.length,community:c.rows.length,initialListCalls:before,extraWarmTabListCalls:0,coverCalls,draftCalls,warm24TabReadsMs:tabMs,searchMs,elapsedMs:performance.now()-t});
 }finally{setArticleCatalogScope(null,null);}
});

test('family-only feed loads fresh data even after the legacy empty-stats shortcut',async()=>{
 setArticleCatalogScope(uid,fid,'unified-family');
 let requests=0;
 const request=async () => {
  requests++;
  return {articles:[{articleId:'a'.repeat(64),articleRevision:1}],cursor:null};
 };
 try {
  const feed=getCatalogFeed(uid,fid,'family');
  startStats(feed,request,next=>{
   next({version:1,revision:1,counts:{all:0}});
   return ()=>{};
  });
  assert.equal((await loadCatalogPage(feed,'all','',request,valid)).rows.length,0);
  assert.equal(requests,0);
  assert.equal(cachedPage(feed,'all','',true),null);
  const page=await loadCatalogPage(feed,'all','',request,valid,null,false,true);
  assert.equal(page.rows.length,1);
  assert.strictEqual(cachedPage(feed,'all','',true),page);
  assert.equal(requests,1);
 }finally{
  setArticleCatalogScope(null,null);
 }
});
