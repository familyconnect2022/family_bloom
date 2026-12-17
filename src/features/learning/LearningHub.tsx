import {useAuditScreen} from '../../services/performance/useAuditScreen';
import React,{useCallback,useMemo,useState} from 'react';
import {ActivityIndicator,Image,Pressable,ScrollView,View} from 'react-native';
import {StatusBar} from 'expo-status-bar';
import {Ionicons} from '@expo/vector-icons';
import {useRouter,useFocusEffect} from 'expo-router';
import {BloomText as Text} from '../../components/ui/BloomText';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Image as Artwork} from 'expo-image';
import {getBloomHeroArt} from '../../theme/storybookHeroRegistry';
import {BloomCard,BloomListRow,BloomSectionHeader,BloomStickyHeader} from '../../components/ui/BloomPageComponents';
import {BloomIconButton} from '../../components/ui/BloomButtonComponents';
import {BLOOM_UI,WEB_LINE,WEB_SPACE,WEB_TYPE,WEB_WEIGHT} from '../../theme/bloomUiTokens';
import {useA3Theme,useA3Typography} from '../../appearance3/useAppearance3';
import {readNativeRecent,updateNativeRecentCover,type RecentArticle} from './nativeRecentArticles';
import {loadRecentCover,peekRecentCover,dropRecentCover,getRecentRows,retainRecentRows} from './recentArticles.cjs';
import {useAuth} from '../../context/AuthContext';
import {nativeArticleRequest} from './familyDocument/draftRequest';
export function LearningTree(){const {colors:c}=useA3Theme();const [garden,setGarden]=useState<'personal'|'family'>('personal');return <View style={{padding:15,borderWidth:1,borderColor:c.border,borderRadius:24,backgroundColor:c.surface,gap:12}}><Text style={{fontSize:20,fontWeight:'800',color:c.primary,textAlign:'center'}}>Cây học tập</Text><View style={{flexDirection:'row',gap:8}}>{(['personal','family'] as const).map(v=><Pressable key={v} accessibilityRole="button" accessibilityState={{selected:garden===v}} onPress={()=>setGarden(v)} style={{flex:1,minWidth:0,justifyContent:'center',paddingVertical:11,borderRadius:18,backgroundColor:garden===v?c.primary:c.softSurface,borderWidth:1,borderColor:c.border}}><Text style={{fontSize:13,fontWeight:'700',textAlign:'center',color:garden===v?c.onPrimary:c.primaryText}}>{v==='personal'?'Vườn của tôi':'Vườn cả nhà'}</Text></Pressable>)}</View><Image accessibilityLabel="Cây học tập minh họa" source={require('../../../assets/editor/learning-tree.png')} resizeMode="contain" style={{width:'100%',aspectRatio:340/214,maxHeight:240}}/><View style={{flexDirection:'row',gap:7}}>{[['🌱','Hạt giống'],['🍃','Lá xanh'],['🌸','Bông hoa']].map(([icon,label])=><View key={label} style={{flex:1,padding:8,borderRadius:15,backgroundColor:c.softSurface,alignItems:'center',gap:4}}><Text style={{fontSize:23}}>{icon}</Text><Text style={{color:c.secondaryText,textAlign:'center',fontSize:11}}>{label}</Text></View>)}</View><Text style={{color:c.secondaryText,textAlign:'center',fontSize:12,lineHeight:19}}>{garden==='personal'?'Cây lớn lên cùng những điều bạn học được.':'Cùng nhau vun đắp khu vườn của cả nhà.'} Chưa có dữ liệu thành quả học tập.</Text></View>;}
export function LearningHub(){const {user,activeFamilyId,activeMembership}=useAuth();return <ScopedHub key={JSON.stringify([user?.uid,activeFamilyId,activeMembership?.familyId])}/>;}
const RecentCover=React.memo(function RecentCover({item,request,uid,familyId}:{item:RecentArticle;request:ReturnType<typeof nativeArticleRequest>;uid:string;familyId:string}){const {colors:c}=useA3Theme();const [src,setSrc]=useState<string|null>(()=>peekRecentCover(uid,familyId,item)?.src??null),[loading,setLoading]=useState(false);useFocusEffect(useCallback(()=>{let live=true;const cached=peekRecentCover(uid,familyId,item);if(item.coverMediaId===null){setSrc(null);setLoading(false);return;}if(cached){setSrc(cached.src);setLoading(false);}else{setLoading(true);}void loadRecentCover(uid,familyId,item,request).then(r=>{if(live){setSrc(r.src);void updateNativeRecentCover(uid,familyId,item,r.coverMediaId);}}).catch(()=>{if(live)setSrc(null);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[item.articleId,item.articleRevision,item.community,item.coverMediaId,request,uid,familyId]));return <View style={{height:BLOOM_UI.dashboard.recentCoverHeight,borderRadius:BLOOM_UI.input.radius,overflow:'hidden',backgroundColor:c.softSurface,alignItems:'center',justifyContent:'center'}}>{src?<Image accessibilityLabel="Ảnh bìa bài viết" source={{uri:src}} resizeMode="cover" onError={()=>{dropRecentCover(uid,familyId,item);setSrc(null);}} style={{width:'100%',height:'100%'}}/>:loading?<ActivityIndicator color={c.primary}/>:<Ionicons name="book-outline" size={44} color={c.primary}/>}</View>;});
function ScopedHub() {
  const router = useRouter();
  const {colors,resolvedMode,selection} = useA3Theme();
  const typography = useA3Typography();
  const {user,activeFamilyId,activeMembership} = useAuth();
  const uid = user?.uid;
  const memberFamilyId = activeMembership?.familyId;
  const request = useMemo(() => uid && activeFamilyId && memberFamilyId === activeFamilyId
    ? nativeArticleRequest(uid,activeFamilyId) : null, [uid,activeFamilyId,memberFamilyId]);
  const [recent,setRecent] = useState<RecentArticle[]>(() =>
    uid && activeFamilyId ? getRecentRows(uid,activeFamilyId) : []);
  const [recentState,setRecentState]=useState<'loading'|'ready'|'error'|'static'>('loading');
  useAuditScreen('learning',recentState);
  useFocusEffect(useCallback(() => {
    setRecentState(uid && activeFamilyId?'loading':'static');
    let live = true;
    if (uid && activeFamilyId) {
      void readNativeRecent(uid,activeFamilyId).then(rows => {
        if (live) setRecent(previous => retainRecentRows(uid,activeFamilyId,previous,rows));
            if(live)setRecentState('ready');
      }).catch(() => {if(live)setRecentState('error');});
    }
    return () => {live = false;};
  },[uid,activeFamilyId]));
  const homeRecent = recent.filter(article => !article.community);
  const openGarden = () => router.push({pathname:'/learning-articles',params:{garden:'1'}});
  return (
    <SafeAreaView style={{flex:1,backgroundColor:colors.softSurface}}>
      <StatusBar style={resolvedMode==='dark'?'light':'dark'}/>
      <BloomStickyHeader centered title="Góc chia sẻ" onBack={()=>router.back()}
        right={<BloomIconButton icon="settings-outline" accessibilityRole="button"
          accessibilityLabel="Cài đặt Góc chia sẻ" onPress={()=>router.push('/learning-settings')}/>}/>
      <View style={{backgroundColor:colors.softSurface,paddingTop:WEB_SPACE.xs}}>
        <Text appearanceTone="primaryText" style={{textAlign:'center',paddingHorizontal:BLOOM_UI.layout.screenPadding,fontSize:WEB_TYPE.secondary}}>
          Chia sẻ kinh nghiệm, kiến thức hữu ích cùng cả nhà
        </Text>
        <Artwork accessible={false} source={getBloomHeroArt('learning',selection.palette)} contentFit="cover"
          style={{width:'100%',aspectRatio:360/138}}/>
      </View>
      <ScrollView style={{backgroundColor:colors.background}} contentContainerStyle={{
        padding:BLOOM_UI.layout.screenPadding,
        gap:BLOOM_UI.layout.sectionGap,
        paddingBottom:WEB_SPACE.xxl,
      }}>
        <View style={{gap:BLOOM_UI.layout.rowGap}}>
          <BloomSectionHeader title="Khám phá" subtitle="Học hỏi và chia sẻ cùng cả nhà" />
          <BloomListRow card icon="chatbubble-ellipses-outline" title="Hỏi cả nhà"
            subtitle="Đặt câu hỏi, nhờ mọi người giải đáp" onPress={() => router.push('/study-questions')} />
          <BloomListRow card icon="book-outline" title="Vườn tri thức"
            subtitle="Chia sẻ bài viết, kinh nghiệm hay" onPress={openGarden} />
          <BloomListRow card icon="library-outline" title="Tủ sách Bloom"
            subtitle="Khám phá kho bài học và sách hay"
            onPress={() => router.push({pathname:'/learning-library',params:{catalog:'1'}})} />
        </View>
        {homeRecent.length > 0 && (
          <View style={{gap:WEB_SPACE.xs}}>
            <BloomSectionHeader title="Bài đang xem" actionIcon="chevron-forward"
              actionLabel="Xem thêm bài viết" onAction={openGarden} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false}
              contentContainerStyle={{gap:BLOOM_UI.layout.rowGap,paddingBottom:WEB_SPACE.xs}}>
              {homeRecent.map(article => (
                <BloomCard key={article.articleId}
                  style={{width:BLOOM_UI.dashboard.recentCardWidth,padding:WEB_SPACE.sm,gap:WEB_SPACE.xs}}
                  onPress={() => router.push({pathname:'/learning-articles',params:{
                    garden:'1',articleId:article.articleId,revision:String(article.articleRevision),
                  }})}>
                  {request && uid && activeFamilyId ? (
                    <RecentCover key={article.articleRevision} item={article} request={request}
                      uid={uid} familyId={activeFamilyId} />
                  ) : (
                    <View style={{height:BLOOM_UI.dashboard.recentCoverHeight,backgroundColor:colors.softSurface,
                      borderRadius:BLOOM_UI.input.radius}} />
                  )}
                  <View style={{minHeight:Math.ceil(2 * WEB_LINE.body * typography.scale / 100)}}>
                    <Text numberOfLines={2} style={{fontSize:WEB_TYPE.body,lineHeight:WEB_LINE.body,
                      fontWeight:WEB_WEIGHT.bold,color:colors.primaryText}}>{article.title}</Text>
                  </View>
                  {!!article.authorName && <Text numberOfLines={1}
                    style={{fontSize:WEB_TYPE.caption,color:colors.primary}}>{article.authorName}</Text>}
                </BloomCard>
              ))}
            </ScrollView>
          </View>
        )}
        <View style={{gap:BLOOM_UI.layout.rowGap}}>
          <BloomSectionHeader title="Góc sáng tạo" />
          <BloomListRow card icon="person-outline" title="Bài viết của tôi"
            subtitle="Quản lý bài viết, bản nháp và đã đăng"
            onPress={() => router.push({pathname:'/learning-editor',params:{publish:'1'}})} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
