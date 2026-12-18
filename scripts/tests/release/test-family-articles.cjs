const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const read=p=>fs.readFileSync(path.resolve(__dirname,'../../..',p),'utf8');
function load(p){const ts=require('typescript'),m={exports:{}};vm.runInNewContext(ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,require:createRequire(path.resolve(__dirname,'../../..',p))});return m.exports;}
test('native article flow reads both scopes and delegates publishing to the shared editor, with explicit withdrawal',()=>{const s=read('src/features/learning/FamilyArticles.tsx'),contract=read('src/features/learning/articleContract.ts'),editor=read('src/features/learning/familyDocument/FamilyEditorScreen.tsx');for(const action of ['articleStatus','publishArticle','readArticle','readArticleMedia','withdrawArticle'])assert((s+contract).includes("action:'"+action+"'"),action);assert(s.includes('listArticles'));assert(s.includes('listCommunityArticles'));assert(s.includes('readCommunityArticleMedia'));assert(s.includes('withdrawCheckedArticle(request,confirmation)'));assert(s.includes('matchesArticleSearch(a,search)'));assert(s.includes('reader.article.authorName'));assert(s.includes('onEditor'));assert(!s.includes('publishCheckedArticle(request'));assert(editor.includes('createNativeEditorTransport'));assert(s.includes('renderFormula(tex,display,align)'));assert(s.includes('data:image'));});
test('publishing opens explicit authenticated editor session; separate from regular offline drafts',()=>{const route=read('src/app/(home)/(learning)/learning-articles.tsx'),editor=read('src/features/learning/familyDocument/FamilyEditorScreen.tsx');assert(route.includes("params:{publish:'1'}"));assert(route.includes('JSON.stringify([user.uid,'));assert(editor.includes("publish==='1'"));assert(route.includes('renderFormula='));assert(route.includes('useFocusEffect'));assert(editor.includes("type==='articlePublished'"));assert(editor.includes("params:{mine:'1',articleId:message.articleId,revision:String(message.revision)}"));assert(route.includes('nativeArticleRequest'));assert(read('src/features/learning/familyDocument/draftRequest.ts').includes("'articleCoverOptions'"));});
test('publication timeout reads the exact server revision without repeating mutation',async()=>{const {publishCheckedArticle}=load('src/features/learning/articleContract.ts');const cover='a'.repeat(64),draftId='b'.repeat(32),article={articleId:'c'.repeat(64),ownerUid:'owner',draftId,title:'Test',articleRevision:2,draftRevision:4,publishedAt:1,visible:true,coverMediaId:cover};const target={draftId,revision:4,previous:{...article,articleRevision:1},options:[cover]};const timeout=Object.assign(Error('timeout'),{code:'REQUEST_TIMEOUT'}),calls=[];const request=async b=>{calls.push(b.action);if(b.action==='publishArticle')throw timeout;return {article};};assert.equal((await publishCheckedArticle(request,target,cover)).articleRevision,2);assert.deepEqual(calls,['publishArticle','articleStatus']);await assert.rejects(()=>publishCheckedArticle(async b=>{if(b.action==='publishArticle')throw timeout;return {article:{...article,draftRevision:3}};},target,cover));await assert.rejects(()=>publishCheckedArticle(request,target,'d'.repeat(64)),/ARTICLE_INVALID_COVER/);});
test('native image queue bounds concurrency and cancels waiting reads',async()=>{const {createArticleMediaQueue}=load('src/features/learning/articleMediaQueue.ts');const q=createArticleMediaQueue(2),calls=[],releases=[];const run=i=>q.enqueue(()=>new Promise(r=>{calls.push(i);releases.push(r);}));const a=run(1),b=run(2),c=run(3),d=run(4);await Promise.resolve();assert.deepEqual(calls,[1,2]);const cancelled=Promise.allSettled([c,d]);q.cancelPending();releases.forEach(r=>r('ok'));await Promise.all([a,b]);assert((await cancelled).every(x=>x.status==='rejected'));assert.deepEqual(calls,[1,2]);});
test('native list remains mounted and modal blocks the background',()=>{const reader=read('src/features/learning/FamilyArticles.tsx'),panes=read('src/features/learning/ArticleReaderPanes.tsx'),modal=read('src/features/learning/ArticleConfirmationDialog.tsx');assert(reader.includes('<ArticleReaderPanes list={listPane} reader={readerPane}'));assert(reader.includes('<BloomStickyHeader centered title="Đọc bài viết" onBack={closeReader}/>'));assert(reader.includes('viewport.observe(cb=>anchor.current?.measureInWindow(cb),row.near)'));assert(reader.includes('return()=>{row.stop();turn.current++;lock.current=null;stopDemand.current?.();stopDemand.current=null;}'));assert(reader.includes('onScroll={viewport.refresh}'));assert(panes.includes("pointerEvents={reading?'none':'auto'}"));assert(panes.includes('>{list}</View>'));assert(modal.includes('rgba(0,0,0,.68)'));assert(modal.includes('if(!busy)onClose()'));assert(reader.includes('if(!lock.current)setConfirmation(null)'));});
test('learning hub keeps native questions and lesson catalogue, offers Web parity and recent article history',()=>{const hub=read('src/features/learning/LearningHub.tsx'),settings=read('src/app/(home)/(learning)/learning-settings.tsx');assert(!hub.includes('<LearningTree/>'));assert(read('src/features/learning/FamilyArticles.tsx').includes('<LearningTree/>'));assert(read('src/features/learning/ArticleCatalogGarden.tsx').includes('<LearningTree/>'));assert(hub.includes('/study-questions'));assert(hub.includes('/learning-settings'));assert(hub.includes('/learning-editor'));assert(settings.includes("create:'1'"));assert(settings.includes("mine:'1'"));assert(hub.includes('readNativeRecent'));assert(hub.includes('Vườn tri thức'));assert(settings.includes('getLearningPenName'));assert(settings.includes('setLearningPenName'));});

test('withdrawal reconciles only the exact owner, identity and next revision without duplicate mutation',async()=>{const {withdrawCheckedArticle}=load('src/features/learning/articleContract.ts');const target={articleId:'c'.repeat(64),ownerUid:'owner',draftId:'draft',title:'Test',articleRevision:3,draftRevision:2,publishedAt:1,visible:true,coverMediaId:null};const withdrawn={...target,visible:false,articleRevision:4},timeout=Object.assign(Error('timeout'),{code:'REQUEST_TIMEOUT'}),calls=[];assert.equal((await withdrawCheckedArticle(async b=>{calls.push(b.action);if(b.action==='withdrawArticle')throw timeout;return {article:withdrawn};},target)).visible,false);assert.deepEqual(calls,['withdrawArticle','articleStatus']);for(const wrong of [{...withdrawn,ownerUid:'other'},{...withdrawn,articleRevision:5},{...withdrawn,visible:true},{...withdrawn,draftRevision:3}])await assert.rejects(()=>withdrawCheckedArticle(async b=>{if(b.action==='withdrawArticle')throw timeout;return {article:wrong};},target));await assert.rejects(()=>withdrawCheckedArticle(async()=>({article:{...withdrawn,articleId:'d'.repeat(64)}}),target),/INVALID_ARTICLE/);});
test('reader focus retains list except editor return; acknowledged withdrawal does not become generic failure on readback',()=>{const route=read('src/app/(home)/(learning)/learning-articles.tsx'),screen=read('src/features/learning/FamilyArticles.tsx'),hub=read('src/features/learning/LearningHub.tsx');assert(route.includes('if(editorPending.current){editorPending.current=false;setEpoch'));assert(route.includes('initialArticle={epoch===0'));assert(screen.includes("patchFeed('family',f=>({...f,articles:[a,...f.articles.filter"));assert(!screen.includes("try{await list();}catch"));assert(screen.includes('rememberNativeRecent'));assert(hub.includes('activeMembership?.familyId])'));});

test('R111 native feeds are independently cached and virtualized',()=>{const s=read('src/features/learning/FamilyArticles.tsx');assert(s.includes('limit:15'));assert(s.includes('<FlatList data={displayed}'));assert(s.includes('onEndReached={next}'));assert(s.includes("feedRef.current[feedKey(v)].status==='idle'"));assert(s.includes('paging.current[key]'));assert(s.includes('opacity:community===scope?1:0'));assert(s.includes('community===scope&&!reader'));assert(!s.includes('setArticles([])'));});

test('R115 native permanent delete requires explicit confirmation and verified publication session',()=>{const s=read('src/features/learning/FamilyArticles.tsx'),route=read('src/app/(home)/(learning)/learning-articles.tsx');assert(s.includes("action:'deleteArticle'"));assert(s.includes('confirmPermanent:true'));assert(s.includes('Xóa vĩnh viễn bài viết?'));assert(s.includes('articles:f.articles.filter(v=>v.articleId!==a.articleId)'));assert(route.includes("body.action==='deleteArticle'"));assert(read('src/features/learning/familyDocument/draftRequest.ts').includes("'deleteArticle'"));assert(read('src/features/learning/familyDocument/nativeEditorTransport.cjs').includes("'deleteArticle'"));});

const c=require('../../../src/features/learning/articleCatalogSession.cjs');
test('catalog session: one watch, 15 rows, normalized query, in-flight reuse, no reads on return, scope isolation',async()=>{c.setArticleCatalogScope('u','f');const f=c.getCatalogFeed('u','f','family');let watches=0,stop=0,requests=0,next;const watch=cb=>{watches++;next=cb;return()=>stop++;};const request=async b=>{requests++;assert.equal(b.limit,15);return {articles:[{articleId:'a',articleRevision:1}],cursor:null};};c.startStats(f,request,watch);c.startStats(f,request,watch);assert.equal(watches,1);next({version:1,revision:1,counts:{all:1}});const [p,q]=await Promise.all([c.loadCatalogPage(f,'all','vu tru',request,()=>true),c.loadCatalogPage(f,'all','vu tru',request,()=>true)]);assert.strictEqual(p,q);assert.equal(requests,1);assert.strictEqual(await c.loadCatalogPage(f,'all','vu tru',request,()=>true),p);assert.equal(requests,1);assert.equal(c.normalize('Vũ Trụ'),'vu tru');next({version:1,revision:2,counts:{all:2}});assert.equal(c.cachedPage(f,'all','vu tru'),null);c.setArticleCatalogScope('u','g');assert.equal(stop,1);assert.equal(c.getCatalogFeed('u','f','family'),null);await assert.rejects(c.loadCatalogPage(f,'all','',request,()=>true),/CATALOG_SCOPE_CHANGED/);c.setArticleCatalogScope(null,null);});

test('R117 native catalog is staged behind the index rollout flag',()=>{assert(read('src/features/learning/FamilyArticles.tsx').includes('EXPO_PUBLIC_ARTICLE_CATALOG_ENABLED'));assert(read('src/features/learning/familyDocument/draftRequest.ts').includes("'searchCommunityArticles'"));assert(read('src/features/learning/ArticleCatalogGarden.tsx').includes('DEBOUNCE_MS'));});

test('R121 personal article shelves and Android settings parity',()=>{const a=read('src/features/learning/FamilyArticles.tsx'),s=read('src/app/(profile)/settings.tsx'),p=read('src/app/(profile)/profile.tsx'),r=read('src/app/(family)/(membership)/family-join-requests.tsx');assert(a.includes('mineOnly&&!scope?{mineOnly:true}'));assert(a.includes('mineOnly?normalize(a.title).includes(personalQuery)'));assert(a.includes('<FlatList horizontal data={items}'));assert(!s.includes('title="Góc học tập"'));assert(s.includes('learning={false}'));assert(p.includes('name="log-out-outline" size={18} color={__a3Colors.primary}'));assert(r.includes('Mọi lời xin đã được xử lý'));assert(r.includes('reviewState===\'loading\''));});

test('R123 native owner article withdrawal preserves original draft and offers draft center',()=>{const screen=read('src/features/learning/FamilyArticles.tsx'),route=read('src/app/(home)/(learning)/learning-articles.tsx');assert(screen.includes("confirmation.ownerUid!==uid||!confirmation.visible"));assert(screen.includes("action('Bản nháp',onDrafts,false,true)"));assert(screen.includes('Mở Bản nháp để tiếp tục soạn.'));assert(route.includes("onDrafts={()=>{editorPending.current=true;router.push({pathname:'/learning-editor',params:{publish:'1'}}"));});

test('R126 native garden hides filters on verified empty feeds and retains two scopes',()=>{const a=read('src/features/learning/FamilyArticles.tsx'),c=read('src/features/learning/ArticleCatalogGarden.tsx'),h=read('src/features/learning/LearningHub.tsx');assert(a.includes("listState==='ready'&&!cursor&&base.length===0"));assert(a.includes('!mineOnly&&hasFeedContent&&!feedEmpty&&<Categories'));assert(c.includes('stats.counts.all===0'));assert(c.includes('!feedEmpty&&allowed&&shownKey.current===criteriaKey'));assert(!h.includes("row('Tri thức nhà mình'"));assert(a.includes("action('Cộng đồng Bloom'"));assert(a.includes("action('Nhà mình'"));});

test('R126 native old withdrawn shelf is reachable only via explicit recovery, not a regular tab',()=>{const a=read('src/features/learning/FamilyArticles.tsx');assert(a.includes("tab==='withdrawn'&&<View style={{flex:1}}>{action('Bài thu hồi cũ'"));assert(!a.includes("()=>setTab('withdrawn')"));});

test('pre-V2 native loading gates hide search and zero counters before actual rows across scopes and drafts',()=>{const a=read('src/features/learning/FamilyArticles.tsx'),c=read('src/features/learning/ArticleCatalogGarden.tsx'),d=read('src/features/learning/familyDocument/DraftCatalogue.tsx'),m=read('src/features/learning/familyDocument/MomentDraftPanel.tsx'),l=read('src/app/(home)/(learning)/learning-library.tsx');assert(a.includes('hasFeedContent=base.length>0'));assert(a.includes('hasFeedContent&&!feedEmpty&&<View'));assert(a.includes("listState==='idle'||listState==='loading'"));assert(c.includes('stats.counts.all>0'));assert(c.includes('hasFeedContent&&!feedEmpty&&<Statistics'));assert(d.includes('complete&&!hasRows'));assert(m.includes('rows.length>0&&<TextInput'));assert(l.includes('items.length>0&&<><BloomScaledInput'));});

test('native garden tree lives in garden and same-row controls stretch; personal preview reserves scaled title and cover slots',()=>{const a=read('src/features/learning/FamilyArticles.tsx'),c=read('src/features/learning/ArticleCatalogGarden.tsx'),h=read('src/features/learning/LearningHub.tsx'),b=read('src/components/ui/BloomButtonComponents/BloomButton.tsx');assert(!h.includes('<LearningTree/>'));assert(a.includes('<LearningTree/>'));assert(c.includes('gardenHeader={gardenHeader}'));assert(a.includes("alignItems:'stretch',gap:8"));assert(a.includes('height:previewTitleHeight'));assert(a.includes('numberOfLines={3}'));assert(a.includes('height:130,borderRadius:12,overflow'));assert(b.includes('flexGrow:1,alignSelf:\'stretch\''));});

test('learning hub matches the family Web destinations and retains the native library',()=>{
 const hub=read('src/features/learning/LearningHub.tsx');
 const titles=Array.from(hub.matchAll(/<BloomListRow[^>]*\btitle="([^"]+)"/g), match=>match[1]);
 assert.deepEqual(titles,['Hỏi cả nhà','Vườn tri thức','Tủ sách Bloom','Bài viết của tôi']);
 assert.match(hub,/pathname:'\/learning-library'/);
 assert.match(hub,/pathname:'\/learning-editor',params:\{publish:'1'\}/);
 assert.match(hub,/recent.filter\(article => !article.community\)/);
});

test('family garden stays on a compact theme-aware category chooser in both native feeds',()=>{
 const indexed=read('src/features/learning/ArticleCatalogGarden.tsx');
 const fallback=read('src/features/learning/FamilyArticles.tsx');
 for(const feed of [indexed,fallback]){
  assert.match(feed,/<GardenCategorySelect value=\{category\} onChange=\{setCategory\} onWrite=\{onEditor\}/);
 }
 const chooser=read('src/features/learning/GardenCategorySelect.tsx');
 assert.match(chooser,/BloomBottomSheet visible=\{open\}/);
 assert.match(chooser,/onChange\(option.id\);setOpen\(false\)/);
 assert.match(chooser,/Tất cả danh mục/);
 assert.match(chooser,/Chưa phân loại/);
});

test('both native garden routes use Web parity category cards, compact article covers and one list spinner',()=>{const a=read('src/features/learning/FamilyArticles.tsx'),c=read('src/features/learning/ArticleCatalogGarden.tsx');assert(a.includes('GardenCategoryCards value={value}'));assert(a.includes('partial={!!cursor}'));assert(a.includes('compact?84:130'));assert(a.includes('Bài viết đã đăng'));assert(a.includes("active&&listState!=='idle'&&listState!=='loading'&&feedback"));assert(c.includes('Danh mục bài viết'));assert(c.includes('value={category} onChange={setCategory}'));assert(c.includes('Bài viết đã đăng'));assert(!c.includes('Chọn danh mục tìm kiếm'));});
test('native picker notifies editor before image processing, only for confirmed nonempty selection',()=>{const p=read('src/features/learning/familyDocument/nativeImagePicker.ts'),h=read('src/features/learning/familyDocument/FamilyEditorScreen.tsx');assert(p.indexOf('if (result.canceled)')>=0);assert(p.indexOf('if (!assets.length)')>p.indexOf('if (result.canceled)'));assert(p.indexOf('onSelected(assets.length)')>p.indexOf('if (!assets.length)'));assert(p.indexOf('onSelected(assets.length)')<p.indexOf('await prepareNativeImage'));assert(h.includes('window.familyBloomImagePending && window.familyBloomImagePending'));assert(h.includes('chooseEditorImages(reply,active,selected'));});

test('published article forwards saved block alignment and keeps inline formulas in wrapping text flow',()=>{const a=read('src/features/learning/FamilyArticles.tsx'),f=read('src/features/study/StudyFormula.tsx'),r=read('src/app/(home)/(learning)/learning-articles.tsx');assert(a.includes("c.attrs?.value?.display==='block'"));assert(a.includes("formula(r[0],'block',formulaAlignment('block'))"));assert(a.includes("formula(c,'inline',align==='center'?'center':align==='right'?'right':'left')"));assert(a.includes("flexWrap:'wrap'"));assert(f.includes("justifyContent:align==='center'?'center'"));assert(r.includes('textScale={typography.scale/100}'));});
test('known zero-count category skips network and revisited cover uses session scoped cache',async()=>{c.setArticleCatalogScope('u','f','1');const f=c.getCatalogFeed('u','f','family');c.startStats(f,async()=>{throw Error('unexpected read');},next=>{next({version:1,revision:1,counts:{all:1,science:0}});return()=>{};});let reads=0;const req=async()=>{reads++;return {dataUrl:'data:image/png;base64,AAAA'};};assert.deepEqual((await c.loadCatalogPage(f,'science','',req,()=>true)).rows,[]);assert.equal(reads,0);const a={articleId:'a',articleRevision:1,coverMediaId:'b'};await Promise.all([c.loadCatalogCover(f,a,req),c.loadCatalogCover(f,a,req)]);assert.equal(reads,1);await c.loadCatalogCover(f,a,req);assert.equal(reads,1);assert.equal(c.peekCatalogCover(c.getCatalogFeed('u','f','community'),a),undefined);c.setArticleCatalogScope('u','f','2');assert.equal(c.peekCatalogCover(f,a),undefined);c.setArticleCatalogScope(null,null);});

test('Plan 1 WA reading geometry preserves blank lines, center formulas and primary category only',()=>{const {readingLayout:l,formulaAlignment:align,paragraphRows:rows}=require('../../../src/features/learning/articleReadingLayout.cjs');const block={type:'bloomFormula',attrs:{value:{display:'block',tex:'x^2+bx=c'}}},inline={type:'bloomFormula',attrs:{value:{display:'inline',tex:'H_2O'}}},text={type:'text',text:'a'},br={type:'hardBreak'};assert.equal(align('block'),'center');assert.equal(l.lineHeight,1.65);assert.equal(l.formulaMargin,8);assert.deepEqual(rows([]),[[]]);assert.deepEqual(rows([text,br,inline,block,br,text]),[[text,br,inline],[block],[br,text]]);const a=read('src/features/learning/FamilyArticles.tsx'),c=read('src/features/learning/ArticleCatalogGarden.tsx');assert(a.includes("formula(r[0],'block',formulaAlignment('block'))"));assert(a.includes('marginVertical:readingLayout.formulaMargin'));assert(a.includes('readingLayout.paragraphAfter'));assert(a.includes("r.length?r.map(text):' '"));assert(!c.includes('group.children'));assert(c.includes('gardenCategory'));});

test('native published image geometry preserves crop, rotation, fit and grouped layouts',()=>{const g=require('../../../src/features/learning/articleImageGeometry.cjs');let x=g.imageGeometry({crop:{left:25},rotation:90,fit:'contain'},180,2);assert.equal(x.rotation,90);assert.equal(x.height,270);assert.equal(x.rw,270);assert.equal(x.rh,180);assert.equal(x.ix,-90);assert.equal(x.iw,360);for(const name of ['auto','vertical','two','three','four','lead','tail','two-three','asymmetric','bookends','magazine','album'])assert.equal(g.layoutPlan(8,name).length,8);const plan=g.layoutPlan(3,'asymmetric'),grid=g.gridGeometry(plan,300,8,100,{0:240});assert(grid.height>=240);assert(grid.tiles[0].width>grid.tiles[1].width);const s=read('src/features/learning/FamilyArticles.tsx');assert(s.includes('<PublishedImageFrame'));assert(s.includes('<PublishedImageGroup'));});

test('Plan 1 article reader back returns to the originating studio or cached list; hardware back respects mutation lock',()=>{
 const reader=read('src/features/learning/FamilyArticles.tsx'),route=read('src/app/(home)/(learning)/learning-articles.tsx'),host=read('src/features/learning/familyDocument/FamilyEditorScreen.tsx');
 assert.match(reader,/<BloomStickyHeader centered title="Đọc bài viết" onBack=\{closeReader\}\/>/);
 assert.match(reader,/<ArticleReaderPanes[^>]*onBack=\{closeReader\}/);
 const close=reader.match(/const closeReader=(.+);/);
 assert(close);
 for(const studio of [false,true])for(const locked of [false,true]){
  const calls=[];const ctx={returnToStudio:studio,lock:{current:locked},onBack:()=>calls.push('studio'),setReader:value=>{assert.equal(value,null);calls.push('list');}};
  vm.runInNewContext('('+close[1]+')()',ctx);
  assert.deepEqual(calls,locked?[]:[studio?'studio':'list']);
 }
 assert(route.includes("returnToStudio={studio==='1'}"));
 assert(host.includes("message.type==='articleRead'"));assert(host.includes("studio:'1'"));
});

test('G2.3B native warm cache requires fresh matching metadata and scope',async()=>{
 const {createArticleReaderCache}=require('../../../src/features/learning/articleReaderCache.cjs');
 const ids=Array.from({length:18},(_,i)=>i.toString(16).padStart(64,'0')),a={articleId:'a'.repeat(64),articleRevision:1,coverMediaId:null},e={mediaIds:ids},dataUrl='data:image/png;base64,AAAA',proof=ids.map(assetId=>({assetId,bytes:3,format:'png'}));let calls=0;
 c.setArticleCatalogScope('u','f','g23b');try{
 const f=c.getCatalogFeed('u','f','family'),req=async()=>{calls++;return {dataUrl};};
 const cold=createArticleReaderCache(req,a.articleId,1,{warm:c.createWarmReaderHandle(f,a,e)});
 await Promise.all([...ids.map(id=>cold(id)),cold(ids[0],false,1)]);assert.equal(calls,18);cold.close();assert.equal(cold.stats().entries,0);
 assert(c.hasWarmReaderBytes(f,a));assert.equal(c.createWarmReaderHandle(f,a,e).get(ids[0]),undefined);
 const handle=c.createWarmReaderHandle(f,a,e,proof),warm=createArticleReaderCache(req,a.articleId,1,{warm:handle});
 await Promise.all(ids.map(id=>warm(id)));assert.equal(calls,18);
 assert.equal(c.createWarmReaderHandle(f,{...a,articleRevision:2},e,proof).get(ids[0]),undefined);
 assert.equal(c.createWarmReaderHandle(c.getCatalogFeed('u','f','community'),a,e,proof).get(ids[0]),undefined);
 c.setArticleCatalogScope('u','other','g23b');await assert.rejects(warm(ids[0]),/READER_SCOPE_CHANGED/);warm.close();
 }finally{c.setArticleCatalogScope(null,null);}
});
test('native reader drops late result after close and rejects invalid base64',async()=>{
 const {createArticleReaderCache,dataInfo}=require('../../../src/features/learning/articleReaderCache.cjs');let resolve;
 const id='a'.repeat(64),load=createArticleReaderCache(()=>new Promise(r=>{resolve=r;}),id,1),pending=load(id),rejected=assert.rejects(pending,/READER_SCOPE_CHANGED/);
 await Promise.resolve();load.close();resolve({dataUrl:'data:image/png;base64,AAAA'});await rejected;assert.equal(load.stats().entries,0);assert.equal(dataInfo('data:image/png;base64,A'),null);
});

test('G2.3D compact binary cache preserves earlier images during a bounded sequential scan',async()=>{
 const {createBoundedMemoryStore}=require('../../../src/media/scopedMemoryCache.cjs');
 const {createArticleReaderCache}=require('../../../src/features/learning/articleReaderCache.cjs');
 const {fromDataUrl,toDataUrl}=require('../../../src/media/nativeArticleBinary.cjs');
 const ids=Array.from({length:6},(_,i)=>i.toString(16).padStart(64,'0')),a={articleId:'a'.repeat(64),articleRevision:1,coverMediaId:null},e={mediaIds:ids},value=fromDataUrl('data:image/png;base64,AAAA'),proof=ids.map(assetId=>({assetId,bytes:3,format:'png'}));
 let now=100,calls=0;
 const store=createBoundedMemoryStore({maxEntries:6,maxBytes:12,ttlMs:60000,clock:()=>now});
 c.setArticleCatalogScope('u','f','g23d');try{
 const f=c.getCatalogFeed('u','f','family'),req=async body=>{assert.equal(body._clientArticleBinary,true);calls++;return {imageBytes:value};};
 const coldHandle=c.createWarmReaderHandle(f,a,e,undefined,store),cold=createArticleReaderCache(req,a.articleId,1,{warm:coldHandle});
 for(const id of ids)assert.equal(await cold(id),toDataUrl(value));cold.close();
 assert.equal(calls,6);assert.deepEqual(store.stats(),{entries:4,bytes:12});assert.equal(coldHandle.diagnostics().admissionSkipped,2);
 const warmHandle=c.createWarmReaderHandle(f,a,e,proof,store),warm=createArticleReaderCache(req,a.articleId,1,{warm:warmHandle});
 for(const id of ids)await warm(id);warm.close();assert.equal(calls,8);assert.equal(warmHandle.diagnostics().hit,4);assert.equal(warmHandle.diagnostics().notRetained,2);assert.equal(warmHandle.diagnostics().admissionSkipped,2);
 assert.equal(c.createWarmReaderHandle(f,a,e,undefined,store).get(ids[0]),undefined);
 const mismatch=c.createWarmReaderHandle(f,a,e,proof.map((m,i)=>i===0?{...m,bytes:4}:m),store);assert.equal(mismatch.get(ids[0]),undefined);assert.equal(mismatch.diagnostics().metadataMismatch,1);assert.equal(warmHandle.get(ids[0]),toDataUrl(value));
 now+=60000;const expired=c.createWarmReaderHandle(f,a,e,proof,store);assert.equal(expired.get(ids[1]),undefined);assert.equal(expired.diagnostics().expired,1);
 c.setArticleCatalogScope('u','other','g23d');assert.equal(warmHandle.get(ids[2]),undefined);
 }finally{c.setArticleCatalogScope(null,null);}
});
test('G2.3D compact cache fits realistic 18-image payload without increasing budget',async()=>{
 const {createArticleReaderCache}=require('../../../src/features/learning/articleReaderCache.cjs');
 const ids=Array.from({length:18},(_,i)=>i.toString(16).padStart(64,'0')),a={articleId:'a'.repeat(64),articleRevision:1,coverMediaId:null},e={mediaIds:ids},value={format:'png',data:new Uint8Array(605394)},proof=ids.map(assetId=>({assetId,bytes:value.data.length,format:'png'}));let calls=0;
 c.setArticleCatalogScope('u','f','g23d-size');try{
 const f=c.getCatalogFeed('u','f','family'),probe=c.createWarmReaderProbe(f),req=async()=>{calls++;return {imageBytes:value};};
 const cold=createArticleReaderCache(req,a.articleId,1,{warm:probe.handle(a,e)});for(const id of ids)await cold(id);cold.close();
 assert.deepEqual(probe.stats(),{entries:18,bytes:18*value.data.length});
 const warm=createArticleReaderCache(req,a.articleId,1,{warm:probe.handle(a,e,proof)});for(const id of ids)await warm(id);warm.close();assert.equal(calls,18);assert.equal(warm.stats().entries,0);probe.close();assert.equal(probe.stats().bytes,0);
 }finally{c.setArticleCatalogScope(null,null);}
});
test('G2.3D bounded binary transport rejects wrong type, oversize, truncation and cancels stream',async()=>{
 const {readNativeBinaryImage,fromDataUrl,toDataUrl}=require('../../../src/media/nativeArticleBinary.cjs');
 for(const n of [1,2,3,7,8193]){const b=Buffer.from(Array.from({length:n},(_,i)=>i%256));const url='data:image/png;base64,'+b.toString('base64');assert.equal(toDataUrl(fromDataUrl(url)),url);}
 let cancelled=0;const response=(chunks,type='image/png',length=null)=>({headers:{get:k=>k==='content-type'?type:length},body:{getReader:()=>({read:async()=>chunks.length?{done:false,value:chunks.shift()}:{done:true},cancel:async()=>{cancelled++;}})}});
 const r=await readNativeBinaryImage(response([Uint8Array.of(1,2),Uint8Array.of(3)],'image/png','3'));assert.deepEqual([...r.data],[1,2,3]);
 await assert.rejects(readNativeBinaryImage(response([Uint8Array.of(1)],'image/png','2')),/INVALID_IMAGE/);
 await assert.rejects(readNativeBinaryImage(response([new Uint8Array(2097153)])),/INVALID_IMAGE/);
 await assert.rejects(readNativeBinaryImage(response([Uint8Array.of(1)],'text/html')),/INVALID_IMAGE/);assert.equal(cancelled,3);
});

test('G2.4 shared viewport geometry and fair bounded scheduler',async()=>{
 const {nearViewport,createMediaScheduler}=require('../../../src/media/articleReaderPolicy.cjs');
 assert(nearViewport({x:10,y:620,width:50,height:100},{x:0,y:0,width:300,height:400}));assert(!nearViewport({x:310,y:20,width:50,height:100},{x:0,y:0,width:300,height:400}));assert(!nearViewport({x:10,y:641,width:50,height:100},{x:0,y:0,width:300,height:400}));
 let release;const gate=new Promise(r=>{release=r;}),started=[],s=createMediaScheduler({limit:1,live:()=>true});
 const jobs=[s.schedule(0,'first',0,async()=>{started.push('first');await gate;})];
 for(const k of ['normal','h1','h2','h3','h4'])jobs.push(s.schedule(0,k,0,()=>{started.push(k);}));
 for(const k of ['h1','h2','h3','h4'])s.promote(0,k);
 release();await Promise.all(jobs);assert.deepEqual(started,['first','h1','h2','h3','normal','h4']);assert.equal(s.stats().queued,0);
});

test('G2.4 native viewport loads only nearby images once and ignores stale callbacks after dispose',()=>{
 const ts=require('typescript'),source=ts.transpileModule(read('src/features/learning/articleViewport.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}},frames=new Map();let seq=0;
 vm.runInNewContext(source,{module:m,exports:m.exports,require:p=>{if(p==='react')return {createContext:()=>({}),useContext:()=>null};if(p==='react-native')return {};assert.equal(p,'../../media/articleReaderPolicy.cjs');return require('../../../src/media/articleReaderPolicy.cjs');},requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id)});
 const flush=()=>{const batch=[...frames.values()];frames.clear();batch.forEach(fn=>fn());};
 const root={measureInWindow:cb=>cb(0,0,300,400)},v=m.exports.createArticleViewport(()=>root),hits=[];let y=1000;
 v.observe(cb=>cb(10,20,50,100),()=>hits.push('near'));
 const off=v.observe(cb=>cb(10,y,50,100),()=>hits.push('far'));
 flush();assert.deepEqual(hits,['near']);v.refresh();flush();assert.deepEqual(hits,['near']);y=500;v.refresh();flush();assert.deepEqual(hits,['near','far']);
 let late;v.observe(cb=>{late=cb;},()=>hits.push('stale'));flush();v.dispose();late(10,20,50,100);assert.deepEqual(hits,['near','far']);off();assert.equal(frames.size,0);
});

test('G2.5 native demand advances past a slow sibling and counts display conversions without retaining data URLs',async()=>{
 const {selectBenchmarkArticle,runBoundedDemand}=require('../../../src/media/articleReaderPolicy.cjs');const rows=[{mediaCountHint:2,n:2},{mediaCountHint:19,n:18},{mediaCountHint:3,n:3}];let calls=0;const open=async a=>{calls++;return {ids:Array(a.n).fill('x')};};const selected=await selectBenchmarkArticle(rows,open);assert.equal(selected.chosen.ids.length,18);assert.equal(calls,1);calls=0;await selectBenchmarkArticle(rows.map(({n})=>({n})),open);assert.equal(calls,3);
 let release;const slow=new Promise(r=>{release=r;}),started=[];const pending=runBoundedDemand([1,2,3],2,async n=>{started.push(n);if(n===1)await slow;});await new Promise(r=>setImmediate(r));assert.deepEqual(started,[1,2,3]);release();await pending;
 const {createArticleReaderCache}=require('../../../src/features/learning/articleReaderCache.cjs');const id='a'.repeat(64),load=createArticleReaderCache(async()=>({imageBytes:{format:'png',data:Uint8Array.of(1,2,3)}}),id,1);assert.equal(await load(id),'data:image/png;base64,AQID');assert.equal(await load(id),'data:image/png;base64,AQID');assert.equal(load.conversionStats().calls,2);assert.equal(load.stats().bytes,3);load.close();assert.equal(load.stats().bytes,0);
});

test('G2.5 native binary fallback encodes exact bytes and enforces declared stream bounds',async()=>{
 const {toDataUrl,readNativeBinaryImage}=require('../../../src/media/nativeArticleBinary.cjs');
 for(const n of [1,2,3,4,5,3071,3072,3073,6143,6144,6145,8191,8192,8193,605394,2097152]){const data=Uint8Array.from({length:n},(_,i)=>(i*31+(i>>>8))&255);Object.defineProperty(data,'toBase64',{value:undefined});assert.equal(toDataUrl({format:'png',data}),'data:image/png;base64,'+Buffer.from(data).toString('base64'));}
 let cancelled=0;const response=(length,chunks)=>({headers:{get:k=>k==='content-type'?'image/png':length},body:{getReader:()=>({read:async()=>chunks.length?{done:false,value:chunks.shift()}:{done:true},cancel:async()=>{cancelled++;}})}});
 for(const length of ['5',null]){const out=await readNativeBinaryImage(response(length,[Uint8Array.of(1,2),Uint8Array.of(3,4,5)]));assert.deepEqual([...out.data],[1,2,3,4,5]);}
 await assert.rejects(readNativeBinaryImage(response('2',[Uint8Array.of(1,2,3)])),/INVALID_IMAGE/);await assert.rejects(readNativeBinaryImage(response('4',[Uint8Array.of(1,2)])),/INVALID_IMAGE/);assert.equal(cancelled,4);
});

test('G2.5 native reader picture consumes manual demand and fences obsolete async results',()=>{
 const source=read('src/features/learning/FamilyArticles.tsx'),p=source.slice(source.indexOf('function Picture('),source.indexOf('function RenderArticlePart'));
 assert(p.includes('stopDemand.current?.();stopDemand.current=null;setError(false)'));
 assert(p.includes('if(turn.current===generation)setSrc(uri)'));
 assert(p.includes('if(turn.current===generation)setError(true)'));
 assert(p.includes('if(lock.current===generation)lock.current=null'));
 assert(p.includes('turn.current++;lock.current=null;setSrc(\'\');setError(false)'));
});
