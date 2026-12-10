import {useEffect,useState,useRef} from 'react';
import {View,Pressable,Image} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Clipboard from 'expo-clipboard';
import {BloomText as Text} from '../../components/ui/BloomText';
import {BloomCard,BloomSectionHeader} from '../../components/ui/BloomPageComponents';
import {useA3Theme} from '../../appearance3/useAppearance3';
import {WEB_SPACE,WEB_TYPE,BLOOM_UI} from '../../theme/bloomUiTokens';
import {start,stop,summary,report,guidedCases,type InspectorSummary} from './dataInspector.cjs';
import {useAuth} from '../../context/AuthContext';
import {isVerifiedDeveloperAccount} from '../../constants/performanceTest';
import {nativeArticleRequest} from '../../features/learning/familyDocument/draftRequest';
import {validArticle} from '../../features/learning/articleContract';
import {articleImages,articlePhotos} from '../../features/learning/articleImageSession';
import {createArticleMediaQueue} from '../../features/learning/articleMediaQueue';
import {runReadOnlyDiagnostics,type DiagnosticResult} from './readOnlyDiagnostics.cjs';
const cases=guidedCases;
export function DataInspectorPanel(){
 const {user,activeFamilyId,learningSessionEpoch,authStatus,profileStatus,membershipStatus,singleSessionStatus}=useAuth();
 const scope=JSON.stringify([user?.uid,user?.emailVerified,activeFamilyId,learningSessionEpoch,authStatus,profileStatus,membershipStatus,singleSessionStatus]);
 return <ScopedInspector key={scope}/>;
}
function ScopedInspector(){
 const {user,activeFamilyId,learningSessionEpoch,profileStatus,membershipStatus,singleSessionStatus}=useAuth();
 const eligible=isVerifiedDeveloperAccount(user)&&!!activeFamilyId&&!!learningSessionEpoch&&profileStatus==='ready'&&membershipStatus==='ready'&&(singleSessionStatus==='active'||singleSessionStatus==='off');
 const live=useRef(true),locked=useRef(false),owner=useRef<string|null>(null);
 const [automatic,setAutomatic]=useState<{diagnostic:DiagnosticResult;inspector:ReturnType<typeof report>;platform:'android';imageProbe:'native-image-get-size'}|null>(null),[autoBusy,setAutoBusy]=useState(false),[step,setStep]=useState('');
 useEffect(()=>{live.current=true;return()=>{live.current=false;if(owner.current&&summary()?.runId===owner.current)stop();};},[]);
 const runAutomatic=async()=>{
  if(!eligible||!user?.uid||!activeFamilyId||locked.current||summary()?.running)return;
  locked.current=true;setAutoBusy(true);setAutomatic(null);setNotice('');
  try{
   if(!start('android','G1-T05A'))throw Error('RECORDER_BUSY');
   const id=summary()?.runId;if(!id)throw Error('RECORDER_MISSING');owner.current=id;
   const guard=()=>live.current&&summary()?.runId===id&&summary()?.running===true;
   const diagnostic=await runReadOnlyDiagnostics({
    request:nativeArticleRequest(user.uid,activeFamilyId),validArticle,photos:root=>articlePhotos(root).photos,
    makeReader:(request,articleId,revision)=>{const queue=createArticleMediaQueue();return articleImages(body=>queue.enqueue(()=>request(body)),articleId,revision);},
    guard,progress:setStep,
    // Dimensions probe, not a claim that the full native reader has rendered.
    decode:async uri=>{let timer:ReturnType<typeof setTimeout>|undefined;try{await new Promise<void>((resolve,reject)=>{timer=setTimeout(()=>reject(Error('IMAGE_TIMEOUT')),10000);Image.getSize(uri,(width,height)=>{if(width>0&&height>0)resolve();else reject(Error('INVALID_IMAGE'));},()=>reject(Error('INVALID_IMAGE')));});}finally{if(timer!==undefined)clearTimeout(timer);}}
   });
   if(!guard())return;stop();setAutomatic({diagnostic,inspector:report(),platform:'android',imageProbe:'native-image-get-size'});setNotice('Đã đo xong. Sao chép JSON để gửi phân tích.');
  }catch{if(live.current)setNotice('Kiểm thử bị gián đoạn. Hãy chạy lại khi phiên đã xác minh.');}
  finally{if(owner.current&&summary()?.runId===owner.current)stop();owner.current=null;locked.current=false;if(live.current){setAutoBusy(false);setState(summary());}}
 };
 const copyAutomatic=async()=>{if(!automatic||!eligible||!live.current)return;try{await Clipboard.setStringAsync(JSON.stringify(automatic,null,2));if(live.current)setNotice('Đã sao chép JSON tự động.');}catch{if(live.current)setNotice('Chưa sao chép được.');}};

 const {colors}=useA3Theme();
 const [index,setIndex]=useState(()=>{const current=summary();const previous=cases.findIndex(c=>c.id===current?.scenarioId);return previous>=0?previous:0;}),[state,setState]=useState<InspectorSummary|null>(()=>summary()),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{if(!state?.running)return;const timer=setInterval(()=>setState(summary()),1000);return()=>clearInterval(timer);},[state?.running]);
 const exportJson=async()=>{const value=report();if(!value||busy)return;setBusy(true);try{const access=await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();if(!access.granted)return;if(report()?.runId!==value.runId)return;const uri=await FileSystem.StorageAccessFramework.createFileAsync(access.directoryUri,'Bloom_Inspector_'+value.runId,'application/json');if(report()?.runId!==value.runId)return;await FileSystem.writeAsStringAsync(uri,JSON.stringify(value,null,2));setNotice('Đã xuất báo cáo JSON.');}catch{setNotice('Chưa xuất được. Có thể sao chép JSON.');}finally{setBusy(false);}};
 const copyJson=async()=>{const value=report();if(!value)return;try{await Clipboard.setStringAsync(JSON.stringify(value,null,2));setNotice('Đã sao chép JSON.');}catch{setNotice('Chưa sao chép được.');}};
 const button=(label:string,onPress:()=>void,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{minHeight:BLOOM_UI.button.standard,justifyContent:'center',opacity:disabled?.45:1}}><Text style={{fontSize:WEB_TYPE.body,color:colors.primary}}>{label}</Text></Pressable>;
 return <View style={{gap:WEB_SPACE.xs}}><BloomSectionHeader title="Bloom Data Inspector" subtitle="G1 · bản đo thử nghiệm, không gửi dữ liệu lên server"/><BloomCard><View style={{gap:WEB_SPACE.xs,padding:WEB_SPACE.sm}}>
 <Text style={{fontSize:WEB_TYPE.cardTitle}}>Bloom Auto Test — One Click</Text>
 <Text style={{color:colors.secondaryText}}>Đọc bài, tải tối đa 3 ảnh, mở lại 5 lần, danh sách bản nháp. Không sửa hay xóa dữ liệu. Kiểm tra kích thước ảnh native; chưa đo toàn giao diện.</Text>
 {button(autoBusy?'Đang kiểm thử: '+step:'Chạy kiểm thử tự động',()=>void runAutomatic(),!eligible||autoBusy||!!state?.running)}
 {automatic&&<>{automatic.diagnostic.cases.filter(c=>!c.id.startsWith('AW-')).map(c=><Text key={c.id}>{c.id} · {c.status} · {c.durationMs??'—'} ms</Text>)}<Text>Ca chưa hỗ trợ: {automatic.diagnostic.cases.filter(c=>c.status==='BLOCKED').length}</Text></>}
 {button('Sao chép JSON tự động',()=>void copyAutomatic(),!automatic||autoBusy||!eligible)}
 <Text style={{fontSize:WEB_TYPE.cardTitle}}>Đo thủ công</Text>
 <Text style={{color:colors.secondaryText}}>G1.2 · Đo từng hành động API, lỗi, cache ảnh và registry listener.</Text>
 {cases.map((c,n)=><View key={c.id}>{button((index===n?'✓ ':'')+c.title,()=>setIndex(n),autoBusy||!!state?.running)}</View>)}
 <Text style={{color:colors.secondaryText}}>{cases[index].id} · {cases[index].hint}</Text>
 {button('Bắt đầu đo',()=>{setNotice(start('android',cases[index].id)?'Đang đo. Rời Cài đặt để thử, sau đó quay lại.':'Không thể bắt đầu.');setState(summary());},autoBusy||!!state?.running)}
 {button('Kết thúc đo',()=>{stop();setState(summary());setNotice('Đã kết thúc.');},autoBusy||!state?.running)}
 <Text>{state?state.scenarioId+' · '+(state.running?'Đang đo':'Đã kết thúc')+' · '+Math.round(state.durationMs/1000)+' giây':'Chưa bắt đầu'}</Text>
 {state&&<><Text>API: {state.counts.apiAttempt} lần thử · {state.counts.apiResponse} phản hồi · {state.counts.apiTransportError} lỗi transport · {state.counts.apiFailed} thất bại</Text><Text>Ảnh: {state.counts.imageCacheReuse} dùng lại · {state.counts.imageCacheMiss} miss · {state.counts.imageRetry} retry</Text><Text>Registry: {state.counts.listenerAcquire} acquire · {state.counts.listenerRelease} release · {state.counts.listenerStart} lần start · {state.counts.listenerStop} lần stop</Text><Text>Sự kiện bỏ qua: {state.droppedEvents}</Text></>}
 <Text style={{color:colors.secondaryText}}>Firestore reads/writes, listener ngoài registry, server, CPU, RAM và bytes: Chưa đo.</Text>
 {button('Xuất JSON',()=>void exportJson(),autoBusy||busy||!state||state.running)}
 {button('Sao chép JSON',()=>void copyJson(),autoBusy||busy||!state||state.running)}
 {!!notice&&<Text>{notice}</Text>}
 </View></BloomCard></View>;
}
