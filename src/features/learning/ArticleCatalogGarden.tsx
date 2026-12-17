import {useAuditScreen} from '../../services/performance/useAuditScreen';
import {GardenCategorySelect} from './GardenCategorySelect';
import {BloomLoading} from '../../components/ui/BloomLoading';
import {BLOOM_UI,WEB_SPACE,WEB_TYPE,WEB_LINE} from '../../theme/bloomUiTokens';
import {BloomStickyHeader} from '../../components/ui/BloomPageComponents';
import {BloomIconButton,BloomRefetchButton} from '../../components/ui/BloomButtonComponents';
import {LearningTree} from './LearningHub';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,FlatList,Image,Pressable,ScrollView,View} from 'react-native';
import {BloomScaledInput as TextInput} from '../../components/ui/BloomScaledInput';
import {Ionicons} from '@expo/vector-icons';
import {BloomText as Text} from '../../components/ui/BloomText';
import {doc,onSnapshot,getFirestore} from '@react-native-firebase/firestore';
import {categoryGroups,categoryInfo} from './articleCategories.cjs';
import {DEBOUNCE_MS,normalize,getCatalogFeed,subscribeStats,startStats,retryStats,cachedPage,loadCatalogPage,peekCatalogCover,forgetCatalogCover,loadCatalogCover,type Feed,type Page,type Readable,type Request,type Stats,type Watch} from './articleCatalogSession.cjs';
type Colors={background:string;surface:string;border:string;primary:string;onPrimary:string;primaryText:string;secondaryText:string;softSurface?:string};
type Scope=Feed['scope'];
type Props={familyOnly?:boolean;onEditor?:()=>void;onSettings?:()=>void;gardenHeader?:React.ReactNode;uid:string;familyId:string;colors:Colors;request:Request;active:boolean;initialCommunity?:boolean;onBack:()=>void;onRead:(a:Readable,community:boolean)=>void;validate:(a:any,community:boolean)=>boolean};
const EMPTY_ROWS:Readable[]=[];
const CATALOG_LIST_STYLE={padding:BLOOM_UI.layout.screenPadding,gap:BLOOM_UI.layout.rowGap,paddingBottom:WEB_SPACE.xxl};
const catalogKey=(a:Readable)=>a.articleId+':'+a.articleRevision;
const tones=['#A78C49','#8471AD','#478DA8','#AF854C','#6C995E','#B96E7F','#B18460','#B278AA','#4E9291','#AE8D4A'];
function watchFor(fid:string,scope:Scope):Watch{return (next,error)=>onSnapshot(doc(getFirestore(),scope==='community'?'bloomCommunityLearningArticleStats/global':'familyLearningArticleStats/'+fid),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)next(s.exists()?s.data():null);},error);}
// Primary categories only. Stored child classifications are preserved.
function gardenCategory(value:string){return value==='all'||value==='uncategorized'||categoryGroups.some(g=>g.id===value)?value:categoryInfo(value)?.group||'all';}
// Both catalog implementations use the same Web-parity controls; counts may be partial on the legacy feed.
export function GardenCategoryCards({value,onChange,colors,count}:{value:string;onChange:(v:string)=>void;colors:Colors;count:(id:string)=>string}){
 const group=categoryGroups.find(g=>g.id===value||g.id===categoryInfo(value)?.group);
 const options=[{id:'all',title:'Tất cả',icon:'apps'},...categoryGroups,{id:'uncategorized',title:'Chưa phân loại',icon:'folder-open'}];
 return <View accessibilityLabel="Danh mục bài viết" style={{gap:8}}><Text style={{color:colors.primary,fontSize:18,fontWeight:'800'}}>Danh mục bài viết</Text><ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{gap:8,paddingBottom:7,alignItems:'stretch'}}>{options.map((g,i)=>{const selected=value===g.id||group?.id===g.id;return <Pressable key={g.id} accessibilityRole="button" accessibilityState={{selected}} accessibilityLabel={g.title+': '+count(g.id)} onPress={()=>onChange(g.id)} style={{width:104,minHeight:100,padding:8,gap:5,borderRadius:17,borderWidth:1,borderColor:selected?colors.primary:colors.border,backgroundColor:selected?colors.primary:colors.surface,alignItems:'center',justifyContent:'center'}}><Ionicons name={(g.icon+'-outline') as React.ComponentProps<typeof Ionicons>['name']} size={24} color={selected?colors.onPrimary:tones[i%tones.length]}/><Text style={{textAlign:'center',color:selected?colors.onPrimary:colors.primaryText,fontSize:13,fontWeight:'700'}}>{g.title}</Text><Text style={{color:selected?colors.onPrimary:colors.primaryText,fontWeight:'800',fontSize:16}}>{count(g.id)}</Text></Pressable>;})}</ScrollView></View>;
}
const Statistics=React.memo(function Statistics({stats,colors,value,onChange}:{stats:Stats|null;colors:Colors;value:string;onChange:(v:string)=>void}){return <GardenCategoryCards colors={colors} value={value} onChange={onChange} count={id=>String(stats?.counts[id]??0)}/>;});
const CatalogCard=React.memo(function CatalogCard({a,f,request,colors,onRead,compact=false}:{compact?:boolean;a:Readable;f:Feed;request:Request;colors:Colors;onRead:(a:Readable,community:boolean)=>void}){
 const [src,setSrc]=useState(()=>peekCatalogCover(f,a)||''),[failed,setFailed]=useState(false);
 const load=useCallback(()=>{let live=true;if(a.coverMediaId){void loadCatalogCover(f,a,request).then(v=>{if(live)setSrc(v||'');}).catch(()=>{if(live)setFailed(true);});}return()=>{live=false;};},[a.articleId,a.articleRevision,a.coverMediaId,f,request]);
 useEffect(()=>load(),[load]);
 return <Pressable accessibilityRole="button" accessibilityLabel={'Đọc '+a.title} onPress={()=>onRead(a,f.scope==='community')} style={{borderWidth:1,borderColor:colors.border,borderRadius:BLOOM_UI.card.radius,backgroundColor:colors.surface,padding:BLOOM_UI.layout.cardPadding,gap:BLOOM_UI.layout.rowGap}}><View style={{flexDirection:'row',alignItems:'flex-start',gap:12}}><View style={{width:BLOOM_UI.article.coverSize,height:BLOOM_UI.article.coverSize,borderRadius:BLOOM_UI.input.radius,backgroundColor:colors.softSurface||colors.background,overflow:'hidden',alignItems:'center',justifyContent:'center'}}>{src?<Image source={{uri:src}} resizeMode="cover" style={{width:'100%',height:'100%'}} onError={()=>{forgetCatalogCover(f,a);setSrc('');setFailed(true);}}/>:a.coverMediaId&&!failed?<ActivityIndicator color={colors.primary}/>:<Ionicons name="book-outline" size={31} color={colors.primary}/>}</View><View style={{flex:1,minWidth:0,gap:4}}><Text numberOfLines={compact?2:3} style={{fontSize:WEB_TYPE.cardTitle,lineHeight:WEB_LINE.cardTitle,fontWeight:'800',color:colors.primaryText}}>{a.title}</Text>{!!a.authorName&&<Text numberOfLines={1} style={{color:colors.secondaryText}}>{a.authorName}</Text>}<Text style={{color:colors.secondaryText,fontSize:WEB_TYPE.secondary,lineHeight:WEB_LINE.secondary}}>{new Date(a.publishedAt).toLocaleDateString('vi-VN')} · {f.scope==='community'?'Cộng đồng Bloom':'Đã đăng'}</Text></View></View><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}><Text style={{color:colors.primary}}>{categoryInfo(a.categoryId)?.title||'Chưa phân loại'}</Text><View style={{width:44,height:44,borderRadius:14,backgroundColor:colors.primary,alignItems:'center',justifyContent:'center'}}><Ionicons name="book-outline" size={22} color={colors.onPrimary}/></View></View></Pressable>;
});
function FeedPanel({uid,familyId,scope,colors,request,active,onRead,validate,gardenHeader,familyOnly=false,onEditor}:Props&{scope:Scope}){
 const [feed,setFeed]=useState(()=>getCatalogFeed(uid,familyId,scope));
 const [stats,setStats]=useState<Stats|null>(feed?.stats??null),[statsError,setStatsError]=useState(!!feed?.statsError),[generation,setGeneration]=useState(feed?.generation??0);
 const [query,setQuery]=useState(feed?.query??''),[category,setCategory]=useState(gardenCategory(feed?.category??'all'));
 const [criteria,setCriteria]=useState(()=>({category:gardenCategory(feed?.category??'all'),q:normalize(feed?.query??'')}));
 const [page,setPage]=useState<Page|null>(()=>feed?cachedPage(feed,criteria.category,criteria.q,familyOnly):null),[loading,setLoading]=useState(false),[error,setError]=useState(false);
 useAuditScreen('garden',error?'error':page?'ready':'loading',!!active&&scope==='family');
 const [refresh,setRefresh]=useState(0);const flight=useRef(false),turn=useRef(0),scrolled=useRef(false),list=useRef<FlatList<Readable>>(null);
 const watch=useMemo(()=>watchFor(familyId,scope),[familyId,scope]);
 const criteriaKey=JSON.stringify([criteria.category,criteria.q]),shownKey=useRef(criteriaKey);
 useEffect(()=>{const f=getCatalogFeed(uid,familyId,scope);if(!f)return;setFeed(f);const update=()=>{setStats(f.stats);setStatsError(f.statsError);setGeneration(f.generation);};update();const stop=subscribeStats(f,update);if(!familyOnly)startStats(f,request,watch);return stop;},[uid,familyId,scope,request,watch,familyOnly]);
 // Start the visible family page while statistics bootstrap. The ordinary
 // page loader joins its flight and remains the only publisher to the UI.
 useEffect(()=>{
  if(!active||familyOnly||scope!=='family'||!feed||feed!==getCatalogFeed(uid,familyId,scope)||feed.stats||feed.statsError||criteria.q||criteria.category!=='all')return;
  void loadCatalogPage(feed,'all','',request,a=>validate(a,false)).catch(()=>{});
 },[active,familyOnly,scope,feed,uid,familyId,criteria.category,criteria.q,request,validate]);
 useEffect(()=>{if(feed){feed.query=query;feed.category=category;}if(criteria.category!==category){setCriteria(old=>({...old,category}));return;}const t=setTimeout(()=>setCriteria(old=>{const q=normalize(query);return old.category===category&&old.q===q?old:{category,q};}),DEBOUNCE_MS);return()=>clearTimeout(t);},[query,category,feed,criteria.category]);
 const feedEmpty=familyOnly?!!page&&!page.rows.length&&!page.cursor&&criteria.category==='all'&&!criteria.q&&!loading&&!error:!!stats&&!statsError&&stats.counts.all===0;
 const hasFeedContent=familyOnly||!!stats&&!statsError&&stats.counts.all>0;
 const allowed=criteria.q.length!==1;
 const load=useCallback(async(cursor:string|null=null,force=false)=>{
  if(!feed||(!familyOnly&&(!stats||feedEmpty))||!allowed||flight.current)return;flight.current=true;const n=++turn.current;setLoading(true);setError(false);
  try{const value=await loadCatalogPage(feed,criteria.category,criteria.q,request,a=>validate(a,scope==='community'),cursor,force,familyOnly);if(turn.current===n&&value)setPage(value);}
  catch{if(turn.current===n)setError(true);}finally{if(turn.current===n){setLoading(false);flight.current=false;}}
 },[feed,stats?.revision,feedEmpty,allowed,criteria.category,criteria.q,request,validate,scope,familyOnly]);
 useEffect(()=>{turn.current++;flight.current=false;setLoading(false);setError(false);if(!familyOnly&&feedEmpty){setPage(null);return;}if(!feed||(!familyOnly&&!stats)||!allowed)return;const changed=shownKey.current!==criteriaKey;shownKey.current=criteriaKey;const cached=cachedPage(feed,criteria.category,criteria.q,familyOnly);setPage(cached);if(changed){scrolled.current=false;}if(!cached)void load();return()=>{turn.current++;flight.current=false;};},[feed,familyOnly?null:stats?.revision,generation,criteriaKey,allowed,refresh,familyOnly?false:feedEmpty]);
 const more=useCallback(()=>{if(active&&scrolled.current&&page?.cursor&&!loading&&!error)void load(page.cursor);},[active,page?.cursor,loading,error,load]);
 const renderArticle=useCallback(({item:a}:{item:Readable})=>feed?<CatalogCard a={a} f={feed} colors={colors} request={request} onRead={onRead} compact={familyOnly}/>:null,[feed,colors,request,onRead,familyOnly]);
 const rows=hasFeedContent&&!feedEmpty&&allowed&&shownKey.current===criteriaKey&&criteria.category===category?page?.rows??EMPTY_ROWS:EMPTY_ROWS;
 const header=<View style={{gap:12}}>{gardenHeader}{!familyOnly&&hasFeedContent&&!feedEmpty&&<Statistics stats={stats} colors={colors} value={category} onChange={setCategory}/>}{!familyOnly&&statsError&&<Pressable onPress={()=>{if(feed)retryStats(feed,request,watch);}}><Text style={{color:colors.secondaryText}}>Thống kê chưa kết nối trực tiếp. Chạm để kết nối lại.</Text></Pressable>}{(familyOnly||hasFeedContent&&!feedEmpty)&&<><View style={{flexDirection:'row',gap:8,alignItems:'center'}}><TextInput value={query} onChangeText={setQuery} accessibilityLabel="Tìm bài hoặc tác giả" placeholder="Tìm bài hoặc tác giả…" placeholderTextColor={colors.secondaryText} maxLength={64} style={{flex:1,minHeight:BLOOM_UI.input.height,padding:WEB_SPACE.sm,borderRadius:BLOOM_UI.input.radius,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface,color:colors.primaryText,fontSize:WEB_TYPE.input}}/><BloomRefetchButton label="Tải lại kết quả" busy={loading} onPress={()=>{if(feed)void load(null,true);else setRefresh(v=>v+1);}}/></View>
 {familyOnly&&<GardenCategorySelect value={category} onChange={setCategory} onWrite={onEditor}/>}
 {!allowed&&<Text style={{color:colors.secondaryText}}>Nhập ít nhất 2 ký tự để tìm kiếm.</Text>}<Text style={{color:colors.primaryText,fontSize:WEB_TYPE.sectionTitle,fontWeight:'800'}}>Bài viết đã đăng</Text></>}</View>;
 const footer=<View style={{gap:10,alignItems:'center'}}>{feedEmpty&&<View style={{alignItems:'center',padding:24,gap:10,borderWidth:1,borderColor:colors.border,borderRadius:20,backgroundColor:colors.surface}}><Ionicons name="book-outline" color={colors.primary} size={42}/><Text style={{fontSize:18,fontWeight:'800',color:colors.primaryText}}>Chưa có bài viết</Text><Text style={{color:colors.secondaryText,textAlign:'center'}}>{scope==='community'?'Những điều hay từ Cộng đồng Bloom sẽ xuất hiện ở đây.':'Những điều hay của cả nhà sẽ xuất hiện ở đây.'}</Text><Pressable onPress={()=>{if(familyOnly)void load(null,true);else if(feed)retryStats(feed,request,watch);}}><Text style={{color:colors.primary}}>Tải lại danh sách</Text></Pressable></View>}{!feedEmpty&&(loading||!familyOnly&&!stats&&!statsError)&&<BloomLoading label="Đang tải bài viết…" skeleton={!page}/>}
 {error&&<Pressable onPress={()=>void load(null,true)}><Text style={{color:colors.primary}}>Chưa tải được bài viết. Chạm để thử lại.</Text></Pressable>}
 {hasFeedContent&&!feedEmpty&&!loading&&!error&&allowed&&page&&!page.rows.length&&<Text style={{color:colors.secondaryText,textAlign:'center',padding:16}}>Chưa có bài viết phù hợp.</Text>}
 {hasFeedContent&&!loading&&page?.cursor&&<Pressable onPress={()=>void load(page.cursor)}><Text style={{color:colors.primary,padding:10}}>Tải thêm bài viết</Text></Pressable>}</View>;
 return <View style={{flex:1,minHeight:0}}><FlatList ref={list} data={rows} keyExtractor={catalogKey} renderItem={renderArticle} ListHeaderComponent={header} ListFooterComponent={footer} contentContainerStyle={CATALOG_LIST_STYLE} initialNumToRender={8} maxToRenderPerBatch={6} windowSize={5} keyboardShouldPersistTaps="handled" onEndReachedThreshold={0.6} onEndReached={more} onScroll={e=>{const n=e.nativeEvent;if(n.contentOffset.y>0){scrolled.current=true;if(n.contentSize.height-n.layoutMeasurement.height-n.contentOffset.y<400)more();}}} scrollEventThrottle={100}/></View>;
}
export function ArticleCatalogGarden(props:Props){
 const [scope,setScope]=useState<Scope>(props.initialCommunity===false?'family':'community'),[visited,setVisited]=useState<Scope[]>([props.initialCommunity===false?'family':'community']);
 const choose=(s:Scope)=>{setScope(s);setVisited(old=>old.includes(s)?old:[...old,s]);};
 const readRef=useRef(props.onRead),validateRef=useRef(props.validate);readRef.current=props.onRead;validateRef.current=props.validate;
 const onRead=useCallback((a:Readable,c:boolean)=>readRef.current(a,c),[]),validate=useCallback((a:any,c:boolean)=>validateRef.current(a,c),[]);
 const c=props.colors;
 if(props.familyOnly)return <View style={{flex:1,minHeight:0,backgroundColor:c.background}}>
  <BloomStickyHeader centered title="Vườn tri thức" onBack={props.onBack} right={props.onSettings?<BloomIconButton icon="settings-outline" accessibilityRole="button" accessibilityLabel="Cài đặt Vườn tri thức" onPress={props.onSettings}/>:undefined}/>
  <FeedPanel {...props} gardenHeader={undefined} onRead={onRead} validate={validate} scope="family"/>
 </View>;
 const gardenHeader=<View style={{gap:12}}><LearningTree/><Text style={{fontSize:22,fontWeight:'800',color:c.primary}}>Khám phá tri thức</Text><View style={{flexDirection:'row',alignItems:'stretch',gap:8}}>{(['community','family'] as const).map(s=><Pressable key={s} accessibilityRole="tab" accessibilityState={{selected:scope===s}} onPress={()=>choose(s)} style={{flex:1,minWidth:0,justifyContent:'center',padding:13,borderRadius:16,borderWidth:1,borderColor:c.border,backgroundColor:scope===s?c.primary:c.surface,alignItems:'center'}}><Text style={{color:scope===s?c.onPrimary:c.primary,fontWeight:'800',textAlign:'center'}}>{s==='community'?'Cộng đồng Bloom':'Nhà mình'}</Text></Pressable>)}</View></View>;
 return <View style={{flex:1,minHeight:0,backgroundColor:c.background}}><BloomStickyHeader centered title="Vườn tri thức" onBack={props.onBack} right={props.onSettings?<BloomIconButton icon="settings-outline" accessibilityLabel="Cài đặt Vườn tri thức" onPress={props.onSettings}/>:undefined}/><View style={{flex:1,minHeight:0}}>{visited.map(s=><View key={s} pointerEvents={scope===s?'auto':'none'} accessibilityElementsHidden={scope!==s} importantForAccessibility={scope===s?'auto':'no-hide-descendants'} style={{position:'absolute',top:0,right:0,bottom:0,left:0,opacity:scope===s?1:0}}><FeedPanel {...props} gardenHeader={gardenHeader} onRead={onRead} validate={validate} scope={s} active={props.active&&scope===s}/></View>)}</View></View>;
}
