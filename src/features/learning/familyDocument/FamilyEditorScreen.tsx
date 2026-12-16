import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,AppState,BackHandler,Keyboard,Pressable,View,Modal,Alert} from 'react-native';
import {useFocusEffect,useRouter,useLocalSearchParams} from 'expo-router';
import {Asset} from 'expo-asset';
import {File} from 'expo-file-system';
import {WebView,type WebViewMessageEvent} from 'react-native-webview';
import {StatusBar} from 'expo-status-bar';
import {SafeAreaView} from 'react-native-safe-area-context';
import {BloomText as Text} from '../../../components/ui/BloomText';
import {useA3Theme,useA3Typography} from '../../../appearance3/useAppearance3';
import {nativeDraftRequest} from './draftRequest';
import {uploadNativeArticleImage} from './nativeArticleImage';
import {createNativeSharingRepository} from '../../study/nativeSharingRepository';
import {createNativeEditorTransport} from './nativeEditorTransport.cjs';
import {chooseEditorImages,type PickerFailure} from './nativeImagePicker';
import {WEB_SPACE,WEB_WEIGHT} from '../../../theme/bloomUiTokens';
import {getAuth} from '@react-native-firebase/auth';
import {type GraphValue} from './graphCore.cjs';
import {checkedFieldValue,readFieldDocument,type FieldValue} from './formDocument.cjs';
import {useAuth} from '../../../context/AuthContext';
import {markArticlesChanged} from '../articleRefresh';
import {reportDeveloperCrash} from '../../../services/error/developerCrashJournal';
import {useBloomToast} from '../../../components/ui/BloomToast';
import {learningSelection,type MomentSelection} from './draftCatalogue.cjs';
export const supportsSharing=(require('../../../../assets/editor/bundle-provenance.json') as {sharingProtocol?:number}).sharingProtocol===1;
const supportsLearningSelection=(require('../../../../assets/editor/bundle-provenance.json') as {learningSelectionProtocol?:number}).learningSelectionProtocol===1;

// Stable isolated origin for IndexedDB; this host is never contacted over the network.
const ORIGIN='https://family-editor.invalid/';
const localDocumentUrl=(url:string)=>url===ORIGIN||url===ORIGIN.slice(0,-1)||url==='about:blank';
const FINISH="window.dispatchEvent(new Event('family-editor:finish'));true;";
const MODULE=require('../../../../assets/editor/family-editor.html');
type Scope={uid:string;familyId:string};

export function FamilyEditorScreen(){
 const {publish,create,settings}=useLocalSearchParams<{publish?:string;create?:string;settings?:string}>();
 const {user,activeFamilyId,activeMembership}=useAuth();
 const theme=useA3Theme();
 if(!user||!activeFamilyId||!activeMembership||activeMembership.familyId!==activeFamilyId)return <SafeAreaView style={{flex:1,backgroundColor:theme.colors.background}}><Text>Hãy đăng nhập và chọn nhà trước khi mở Editor.</Text></SafeAreaView>;
 return <OfflineEditor key={JSON.stringify([user.uid,activeFamilyId])} uid={user.uid} familyId={activeFamilyId} syncForPublish={publish==='1'} startNew={create==='1'} startSettings={settings==='1'}/>;
}
export function NativeSharingScreen({questionId,startCompose=false}:{questionId?:string;startCompose?:boolean}){const {user,activeFamilyId,activeMembership,userProfile,singleSessionStatus,learningSessionEpoch}=useAuth();const c=useA3Theme().colors;if(!supportsSharing||!user||!activeFamilyId||activeMembership?.familyId!==activeFamilyId)return <SafeAreaView style={{flex:1,backgroundColor:c.background}}><Text>Góc chia sẻ chưa sẵn sàng.</Text></SafeAreaView>;return <OfflineEditor key={JSON.stringify([user.uid,activeFamilyId,learningSessionEpoch,activeMembership.role,questionId,startCompose])} uid={user.uid} familyId={activeFamilyId} sharing={{authorName:userProfile?.displayName||'Người nhà',avatarUrl:userProfile?.avatarUrl,writable:singleSessionStatus==='off'||singleSessionStatus==='active',questionId,startCompose}}/>;}
type Sharing={authorName:string;avatarUrl?:string|null;writable:boolean;questionId?:string;startCompose?:boolean};
type Field={id:string;caption:string;richBody:string|null};
type Reader={caption:string;richBody:string};
function OfflineEditor({uid,familyId,field,reader,sharing,graph,onClose,onApply,finishRef,syncForPublish=false,startNew=false,startSettings=false}:Scope&{syncForPublish?:boolean;startNew?:boolean;startSettings?:boolean;sharing?:Sharing;graph?:GraphValue;field?:Field;reader?:Reader;onClose?:()=>void;onApply?:(value:FieldValue)=>void;finishRef?:React.MutableRefObject<()=>void>}){
 const router=useRouter(),theme=useA3Theme(),typography=useA3Typography(),c=theme.colors,{showToast}=useBloomToast();
 const web=useRef<WebView>(null),ready=useRef(false),closing=useRef(false),keyboard=useRef(false);
 const [html,setHtml]=useState<string|null>(null),[error,setError]=useState(''),[opened,setOpened]=useState(false),[attempt,setAttempt]=useState(0);
 // Opt-in: an explicit article workflow enables sync for this editor session only.
 const syncEnabled=!field&&!reader&&!sharing&&!graph&&(syncForPublish||process.env.EXPO_PUBLIC_FAMILY_EDITOR_DRAFTS_ENABLED==='1');
 const [initialSelection,setInitialSelection]=useState<MomentSelection|null>(null),selectionTaken=useRef(false);
 const [selectionReady,setSelectionReady]=useState(!syncEnabled||!supportsLearningSelection);
 useEffect(()=>{if(!syncEnabled||!supportsLearningSelection||selectionTaken.current)return;selectionTaken.current=true;setInitialSelection(learningSelection.take(uid,familyId));setSelectionReady(true);},[uid,familyId,syncEnabled]);
 const {user:authUser,learningSessionEpoch,authorizeLearningPublication,activeFamilyId,activeMembership}=useAuth();
 const authRef=useRef({authorizeLearningPublication,activeFamilyId,uid:authUser?.uid,learningSessionEpoch,role:activeMembership?.role});authRef.current={authorizeLearningPublication,activeFamilyId,uid:authUser?.uid,learningSessionEpoch,role:activeMembership?.role};
 const picker=useRef<{id:string;controller:AbortController;cancel?:()=>void}|null>(null),mounted=useRef(true);
 const [pickingMedia,setPickingMedia]=useState(false);
 const [pickerFailures,setPickerFailures]=useState<PickerFailure[]>([]);
 const sharingRef=useRef(sharing);sharingRef.current=sharing;
 const sharingScope=sharing?JSON.stringify([learningSessionEpoch,activeMembership?.role]):null;
 const sharingRepo=useMemo(()=>createNativeSharingRepository({uid,familyId,name:()=>sharingRef.current?.authorName||'Người nhà',authorize:()=>authRef.current.authorizeLearningPublication(uid,familyId),active:()=>mounted.current&&ready.current&&!closing.current&&getAuth().currentUser?.uid===uid&&authRef.current.uid===uid&&authRef.current.activeFamilyId===familyId&&authRef.current.learningSessionEpoch===learningSessionEpoch&&authRef.current.role===activeMembership?.role}),[uid,familyId,sharingScope]);
 const transport=useMemo(()=>createNativeEditorTransport({request:(body,signal)=>sharingRef.current?sharingRepo(body,signal):body.action==='uploadLocalArticleMedia'?uploadNativeArticleImage(uid,familyId,body,signal):nativeDraftRequest(uid,familyId,body,signal),authorize:()=>authRef.current.authorizeLearningPublication(uid,familyId),active:()=>mounted.current&&ready.current&&!closing.current&&getAuth().currentUser?.uid===uid&&authRef.current.uid===uid&&authRef.current.activeFamilyId===familyId,reply:(id,ok,value)=>{const payload=JSON.stringify([id,ok,value]).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');web.current?.injectJavaScript(`window.familyBloomDraftReply && window.familyBloomDraftReply(...${payload});true;`);}}),[uid,familyId,sharingRepo]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;picker.current?.controller.abort();picker.current=null;transport.cancel();};},[transport]);
 const config=useMemo(()=>({uid,familyId,syncEnabled,startNew,startSettings,autoOpenSelection:true,sessionEpoch:syncEnabled?learningSessionEpoch??undefined:undefined,graph,fontFamily:typography.font==='classic'?'serif':'sans-serif',field,reader,sharing,initialSelection:initialSelection??undefined,scale:typography.scale,colors:{primaryText:c.primaryText,secondaryText:c.secondaryText,primary:c.primary,onPrimary:c.onPrimary,background:c.background,surface:c.surface,border:c.border,softSurface:c.softSurface,accentBg:c.accentBg}}),[uid,familyId,syncEnabled,startNew,startSettings,learningSessionEpoch,field,reader,sharing,graph,initialSelection,typography.scale,typography.font,c]);
 const configRef=useRef(config);configRef.current=config;
 // G2.6: optional login draft pulls yield when the editor route loses focus or the app backgrounds.
 const routeFocused=useRef(false),foreground=useRef(false);
 const updateForeground=useCallback((active:boolean)=>{
  if(foreground.current===active)return;
  foreground.current=active;
  if(syncEnabled&&ready.current&&!closing.current)web.current?.injectJavaScript(`window.familyBloomSetForeground && window.familyBloomSetForeground(${active});true;`);
 },[syncEnabled]);
 useFocusEffect(useCallback(()=>{
  routeFocused.current=true;updateForeground(AppState.currentState==='active');
  return()=>{routeFocused.current=false;updateForeground(false);};
 },[updateForeground]));
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>updateForeground(routeFocused.current&&state==='active'));return()=>sub.remove();},[updateForeground]);
 const source=useMemo(()=>html&&selectionReady?{html,baseUrl:ORIGIN}:null,[html,selectionReady]);
 const exit=useCallback(()=>{if(closing.current)return;closing.current=true;picker.current?.controller.abort();if(onClose){onClose();return;}if(router.canGoBack())router.back();else router.replace('/learning-library');},[router,onClose]);
 const configure=useCallback(()=>{if(!ready.current)return;const serialized=JSON.stringify({...configRef.current,foreground:foreground.current&&!closing.current}).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');web.current?.injectJavaScript(`window.familyBloomStart && window.familyBloomStart(${serialized});true;`);},[]);
 useEffect(()=>{let alive=true;void(async()=>{try{const asset=await Asset.fromModule(MODULE).downloadAsync();if(!asset.localUri)throw Error('missing asset');const content=await new File(asset.localUri).text();if(!content.includes('Content-Security-Policy')||!content.includes('familyBloomStart')||(supportsLearningSelection&&!content.includes('INVALID_SELECTED_LEARNING_DRAFT'))||((field||reader)&&!content.includes('FIELD_INVALID_PUBLICATION')))throw Error('invalid bundle');if(alive)setHtml(content);}catch{if(alive)setError('Chưa mở được trình soạn thảo. Bạn thử lại nhé.');}})();return()=>{alive=false;};},[attempt]);
 useEffect(()=>{configure();},[config,configure]);
 useEffect(()=>{const show=Keyboard.addListener('keyboardDidShow',()=>{keyboard.current=true;}),hide=Keyboard.addListener('keyboardDidHide',()=>{keyboard.current=false;});return()=>{show.remove();hide.remove();};},[]);
 useEffect(()=>{if(opened||error)return;const timeout=setTimeout(()=>setError('Trình soạn thảo chưa phản hồi. Bản nháp đã lưu vẫn được giữ.'),15000);return()=>clearTimeout(timeout);},[attempt,opened,error]);
 // The native message bridge can attach after the bundled script emitted ready.
 // Ask the already loaded local document to repeat its handshake; never relax its navigation policy.
 const handshake=useCallback(()=>{web.current?.injectJavaScript("(function(){if(typeof window.familyBloomStart==='function'&&window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify({protocol:1,type:document.getElementById('root')?.childElementCount?'rendered':'ready'}));}})();true;");},[]);
 useEffect(()=>{if(!source||opened||error)return;const timer=setInterval(handshake,500);return()=>clearInterval(timer);},[source,opened,error,handshake]);
 const retry=()=>{ready.current=false;transport.cancel();picker.current?.controller.abort();picker.current=null;setPickingMedia(false);setPickerFailures([]);setOpened(false);setHtml(null);setError('');setAttempt(v=>v+1);};
 const finish=useCallback(()=>{if(error||!html||!opened||!ready.current){exit();return;}web.current?.injectJavaScript(FINISH);},[error,html,opened,exit]);
 useEffect(()=>{if(finishRef)finishRef.current=finish;},[finishRef,finish]);
 useFocusEffect(useCallback(()=>{if(onClose)return;const handler=BackHandler.addEventListener('hardwareBackPress',()=>{if(keyboard.current){Keyboard.dismiss();return true;}finish();return true;});return()=>handler.remove();},[finish,onClose]));
 const openMediaPicker=useCallback((id:unknown)=>{
  if(field||reader||!ready.current||closing.current||picker.current||getAuth().currentUser?.uid!==uid||
    typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id)||authRef.current.activeFamilyId!==familyId)return;
  const controller=new AbortController();
  const active=()=>mounted.current&&!closing.current&&picker.current?.id===id&&
    getAuth().currentUser?.uid===uid&&authRef.current.activeFamilyId===familyId;
  function reply(index:number,total:number,mime:string,data:string,error:string){
   if(!active())return;
   const payload=JSON.stringify([id,index,total,mime,data,error,!error&&total>0]);
   web.current?.injectJavaScript(`window.familyBloomImageReply && window.familyBloomImageReply(...${payload});true;`);
  }
  picker.current={id,controller,cancel:()=>{reply(0,0,'','','CANCELLED');controller.abort();}};
  setPickerFailures([]);
  function selected(total:number){
   if(!active()||!total)return;
   setPickingMedia(true);
   web.current?.injectJavaScript(`window.familyBloomImagePending && window.familyBloomImagePending(${JSON.stringify(id)},${total});true;`);
  }
  void chooseEditorImages(reply,active,selected,failures=>{if(active())setPickerFailures(failures);},
   controller.signal,!!sharing).catch(()=>reply(0,0,'','','PICK_FAILED')).finally(()=>{
    if(picker.current?.id!==id)return;
    picker.current=null;
    if(mounted.current)setPickingMedia(false);
   });
 },[field,reader,uid,familyId,sharing]);
 const receive=useCallback((event:WebViewMessageEvent)=>{const {data,url}=event.nativeEvent;if(data.length>3500000||!localDocumentUrl(url))return;try{const message=JSON.parse(data);if(message.protocol!==1)return;if(graph&&message.type!=='ready'&&message.type!=='rendered'&&message.type!=='closed'&&message.type!=='error')return;if(message.type==='dismissEditorKeyboard'){if(ready.current&&!closing.current&&getAuth().currentUser?.uid===uid&&authRef.current.activeFamilyId===familyId)Keyboard.dismiss();return;}if(message.type==='sharingSettings'){if(sharing&&ready.current&&!closing.current&&getAuth().currentUser?.uid===uid)router.push('/learning-settings' as never);return;}if(message.type==='articleRead'){if(field||reader||sharing||!syncEnabled||!ready.current||closing.current||getAuth().currentUser?.uid!==uid||typeof message.articleId!=='string'||!(/^[a-f0-9]{64}$/).test(message.articleId)||!Number.isSafeInteger(message.revision)||message.revision<1)return;updateForeground(false);router.push({pathname:'/learning-articles',params:{mine:'1',articleId:message.articleId,revision:String(message.revision),studio:'1'}} as never);return;}if(message.type==='articlePublished'||message.type==='articles'){if(field||reader||!syncEnabled||!ready.current||closing.current||getAuth().currentUser?.uid!==uid)return;if(message.type==='articlePublished'){if(typeof message.articleId!=='string'||!(/^[a-f0-9]{64}$/).test(message.articleId)||!Number.isSafeInteger(message.revision)||message.revision<1)return;markArticlesChanged();showToast({type:'success',title:'Đã đăng bài'});closing.current=true;router.replace({pathname:'/learning-articles',params:{mine:'1',articleId:message.articleId,revision:String(message.revision)}} as never);}else{closing.current=true;router.replace({pathname:'/learning-articles',params:{mine:'1',tab:message.tab==='withdrawn'?'withdrawn':'published'}} as never);}return;}if(message.type==='fieldResult'){if(!field||!onApply||!ready.current||closing.current||message.id!==field.id||getAuth().currentUser?.uid!==uid||typeof message.caption!=='string')return;try{const richBody=checkedFieldValue(message.richBody,message.caption);if(message.richBody!==richBody)throw Error('INVALID_FIELD');closing.current=true;onApply({caption:message.caption,richBody});}catch{setError('Nội dung chưa hợp lệ; bản nháp vẫn được giữ.');}return;}if(message.type==='pickImages'){openMediaPicker(message.id);return;}if(message.type==='draftRequest'){if((!syncEnabled&&!sharing)||field||reader)return;transport.receive(message.id,message.body);return;}if(message.type==='ready'){if(!ready.current){ready.current=true;configure();}}else if(message.type==='rendered'&&ready.current){setOpened(true);}else if(message.type==='closed'&&ready.current){exit();}else if(message.type==='error'){setError('Editor không thể khởi tạo an toàn. Bản nháp cục bộ không bị xóa.');}}catch{/* Ignore malformed or unrelated messages. */}},[configure,exit,uid,familyId,syncEnabled,field,reader,sharing,graph,onApply,router,showToast,transport,openMediaPicker,updateForeground]);
 // The enclosing native view owns the status bar and navigation insets.
 return <SafeAreaView edges={['top','right','bottom','left']} style={{flex:1,backgroundColor:c.background}}>
  <StatusBar style={theme.resolvedMode==='dark'?'light':'dark'}/>
  {(field||reader||error)&&<View style={{minHeight:52,paddingHorizontal:16,flexDirection:'row',alignItems:'center',justifyContent:'space-between',backgroundColor:c.surface,borderBottomWidth:1,borderColor:c.border}}><Text style={{fontSize:18,fontWeight:'800',color:c.primaryText}}>{field?'Soạn nội dung':reader?'Nội dung':'Soạn bài viết'}</Text><Pressable accessibilityRole="button" onPress={finish} style={{padding:12}}><Text style={{color:c.primary,fontWeight:'800'}}>{opened&&!error?'Xong':'Quay lại'}</Text></Pressable></View>}
  {(pickingMedia||pickerFailures.length>0)&&<View style={{backgroundColor:c.surface,borderBottomWidth:1,borderColor:c.border,paddingHorizontal:WEB_SPACE.sm,paddingVertical:WEB_SPACE.xs,gap:WEB_SPACE.xs}}>
   {pickingMedia&&<View style={{flexDirection:'row',alignItems:'center',gap:WEB_SPACE.xs}}>
    <ActivityIndicator color={c.primary}/><Text style={{color:c.primaryText,flex:1}}>Đang chuẩn bị ảnh…</Text>
    <Pressable accessibilityRole="button" hitSlop={WEB_SPACE.xs} onPress={()=>picker.current?.cancel?.()}><Text style={{color:c.primary,fontWeight:WEB_WEIGHT.bold}}>Hủy</Text></Pressable>
   </View>}
   {!pickingMedia&&pickerFailures.length>0&&<View style={{flexDirection:'row',alignItems:'center',gap:WEB_SPACE.xs}}>
    <Text accessibilityLiveRegion="polite" style={{color:c.primaryText,flex:1}}>{pickerFailures.map(issue=>`Ảnh ${issue.index} · ${issue.message} (${issue.code})`).join('\n')}</Text>
    <Pressable accessibilityRole="button" hitSlop={WEB_SPACE.xs} onPress={()=>setPickerFailures([])}><Text style={{color:c.primary,fontWeight:WEB_WEIGHT.bold}}>Đóng</Text></Pressable>
   </View>}
  </View>}
  {error?<View style={{flex:1,justifyContent:'center',padding:20,gap:12}}><Text style={{color:c.primaryText}}>{error}</Text><Pressable accessibilityRole="button" onPress={retry} style={{padding:12,backgroundColor:c.primary,borderRadius:12}}><Text style={{color:c.onPrimary,textAlign:'center'}}>Thử lại</Text></Pressable><Pressable accessibilityRole="button" onPress={exit}><Text style={{color:c.primary}}>Quay lại</Text></Pressable></View>:source?<View style={{flex:1}}><WebView key={attempt} ref={web} source={source} style={{flex:1,backgroundColor:c.background}} originWhitelist={['*']} onShouldStartLoadWithRequest={r=>localDocumentUrl(r.url)} onLoadEnd={handshake} onMessage={receive} javaScriptEnabled domStorageEnabled allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false} javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false} mixedContentMode="never" thirdPartyCookiesEnabled={false} sharedCookiesEnabled={false} onError={()=>{reportDeveloperCrash(Error('Editor load failed'),'editor_webview',false);setError('Không mở được Editor.');}} onRenderProcessGone={()=>{reportDeveloperCrash(Error('Editor renderer gone'),'editor_webview',false);setError('Editor bị gián đoạn. Bản nháp đã lưu không bị xóa.');}}/>{!opened&&<View pointerEvents="none" style={{position:'absolute',top:0,bottom:0,left:0,right:0,alignItems:'center',justifyContent:'center',backgroundColor:c.background,gap:10}}><ActivityIndicator color={c.primary}/><Text>Đang mở trình soạn thảo…</Text></View>}</View>:<View style={{flex:1,alignItems:'center',justifyContent:'center'}}><ActivityIndicator color={c.primary}/><Text>Đang mở Family Editor…</Text></View>}
 </SafeAreaView>;
}

export function NativePublishedGraphModal({graph,onClose}:{graph:GraphValue;onClose:()=>void}){
 const {user,activeFamilyId}=useAuth();
 if(!user||!activeFamilyId)return null;
 return <Modal visible animationType="slide" onRequestClose={onClose}>
  <OfflineEditor uid={user.uid} familyId={activeFamilyId} graph={graph} onClose={onClose}/>
 </Modal>;
}

const fieldEnabled=process.env.EXPO_PUBLIC_FAMILY_FIELD_EDITOR_ENABLED==='1';
export function MomentFieldControl({caption,richBody,disabled,onChange}:{caption:string;richBody?:string|null;disabled?:boolean;onChange:(value:FieldValue)=>void}){
 const {user,activeFamilyId,activeMembership}=useAuth(),c=useA3Theme().colors;
 const [open,setOpen]=useState(false);const id=useRef<{scope:string;caption:string;richBody:string|null;id:string}|null>(null),finish=useRef<()=>void>(()=>{});
 const scope=JSON.stringify([user?.uid,activeFamilyId]),valid=!!readFieldDocument(richBody,caption);
 if(!user||!activeFamilyId||activeMembership?.familyId!==activeFamilyId||(!fieldEnabled&&!valid))return null;
 const uid=user.uid,familyId=activeFamilyId;
 const start=()=>{if(disabled||!fieldEnabled)return;if(!id.current||id.current.scope!==scope||id.current.caption!==caption||id.current.richBody!==(richBody??null)){const hex=Date.now().toString(16).padStart(12,'0')+Array.from({length:20},()=>Math.floor(Math.random()*16).toString(16)).join('');id.current={scope,caption,richBody:richBody??null,id:hex.slice(-32)};}Keyboard.dismiss();setOpen(true);};
 const button={padding:10,borderRadius:10,borderWidth:1,borderColor:c.border};
 return <View style={{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:12}}>{fieldEnabled&&<Pressable style={button} disabled={disabled} onPress={start}><Text style={{color:c.primary}}>{valid?'Chỉnh nội dung định dạng':'Mở Family Editor'}</Text></Pressable>}{valid&&<Pressable style={button} disabled={disabled} onPress={()=>Alert.alert('Chuyển về văn bản thường?','Định dạng sẽ bị bỏ khi lưu biểu mẫu.',[{text:'Hủy',style:'cancel'},{text:'Chuyển',onPress:()=>{onChange({caption,richBody:null});id.current=null;}}])}><Text style={{color:c.primary}}>Văn bản thường</Text></Pressable>}{open&&id.current?.scope===scope&&<Modal visible animationType="slide" onRequestClose={()=>finish.current()}><OfflineEditor key={id.current.id} uid={uid} familyId={familyId} field={{id:id.current.id,caption,richBody:richBody??null}} onClose={()=>setOpen(false)} onApply={v=>{onChange(v);id.current=null;setOpen(false);}} finishRef={finish}/></Modal>}</View>;
}
export function MomentFieldReaderControl({caption,richBody}:{caption:string;richBody?:string|null}){
 const {user,activeFamilyId,activeMembership}=useAuth(),c=useA3Theme().colors;const [open,setOpen]=useState(false),finish=useRef<()=>void>(()=>{});
 if(!user||!activeFamilyId||activeMembership?.familyId!==activeFamilyId||!richBody||!readFieldDocument(richBody,caption))return null;
 return <><Pressable onPress={()=>setOpen(true)} style={{paddingHorizontal:16,paddingBottom:12}}><Text style={{color:c.primary}}>Xem nội dung định dạng</Text></Pressable>{open&&<Modal visible animationType="slide" onRequestClose={()=>setOpen(false)}><OfflineEditor uid={user.uid} familyId={activeFamilyId} reader={{caption,richBody}} onClose={()=>setOpen(false)} finishRef={finish}/></Modal>}</>;
}
