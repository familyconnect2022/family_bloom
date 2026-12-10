import {useEffect,useState} from 'react';
import {View,Pressable} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Clipboard from 'expo-clipboard';
import {BloomText as Text} from '../../components/ui/BloomText';
import {BloomCard,BloomSectionHeader} from '../../components/ui/BloomPageComponents';
import {useA3Theme} from '../../appearance3/useAppearance3';
import {WEB_SPACE,WEB_TYPE,BLOOM_UI} from '../../theme/bloomUiTokens';
import {start,stop,summary,report,guidedCases,type InspectorSummary} from './dataInspector.cjs';
const cases=guidedCases;
export function DataInspectorPanel(){
 const {colors}=useA3Theme();
 const [index,setIndex]=useState(()=>{const current=summary();const previous=cases.findIndex(c=>c.id===current?.scenarioId);return previous>=0?previous:0;}),[state,setState]=useState<InspectorSummary|null>(()=>summary()),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{if(!state?.running)return;const timer=setInterval(()=>setState(summary()),1000);return()=>clearInterval(timer);},[state?.running]);
 const exportJson=async()=>{const value=report();if(!value||busy)return;setBusy(true);try{const access=await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();if(!access.granted)return;if(report()?.runId!==value.runId)return;const uri=await FileSystem.StorageAccessFramework.createFileAsync(access.directoryUri,'Bloom_Inspector_'+value.runId,'application/json');if(report()?.runId!==value.runId)return;await FileSystem.writeAsStringAsync(uri,JSON.stringify(value,null,2));setNotice('Đã xuất báo cáo JSON.');}catch{setNotice('Chưa xuất được. Có thể sao chép JSON.');}finally{setBusy(false);}};
 const copyJson=async()=>{const value=report();if(!value)return;try{await Clipboard.setStringAsync(JSON.stringify(value,null,2));setNotice('Đã sao chép JSON.');}catch{setNotice('Chưa sao chép được.');}};
 const button=(label:string,onPress:()=>void,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{minHeight:BLOOM_UI.button.standard,justifyContent:'center',opacity:disabled?.45:1}}><Text style={{fontSize:WEB_TYPE.body,color:colors.primary}}>{label}</Text></Pressable>;
 return <View style={{gap:WEB_SPACE.xs}}><BloomSectionHeader title="Bloom Data Inspector" subtitle="G1 · bản đo thử nghiệm, không gửi dữ liệu lên server"/><BloomCard><View style={{gap:WEB_SPACE.xs,padding:WEB_SPACE.sm}}>
 <Text style={{color:colors.secondaryText}}>G1.2 · Đo từng hành động API, lỗi, cache ảnh và registry listener.</Text>
 {cases.map((c,n)=><View key={c.id}>{button((index===n?'✓ ':'')+c.title,()=>setIndex(n),!!state?.running)}</View>)}
 <Text style={{color:colors.secondaryText}}>{cases[index].id} · {cases[index].hint}</Text>
 {button('Bắt đầu đo',()=>{setNotice(start('android',cases[index].id)?'Đang đo. Rời Cài đặt để thử, sau đó quay lại.':'Không thể bắt đầu.');setState(summary());},!!state?.running)}
 {button('Kết thúc đo',()=>{stop();setState(summary());setNotice('Đã kết thúc.');},!state?.running)}
 <Text>{state?state.scenarioId+' · '+(state.running?'Đang đo':'Đã kết thúc')+' · '+Math.round(state.durationMs/1000)+' giây':'Chưa bắt đầu'}</Text>
 {state&&<><Text>API: {state.counts.apiAttempt} lần thử · {state.counts.apiResponse} phản hồi · {state.counts.apiTransportError} lỗi transport · {state.counts.apiFailed} thất bại</Text><Text>Ảnh: {state.counts.imageCacheReuse} dùng lại · {state.counts.imageCacheMiss} miss · {state.counts.imageRetry} retry</Text><Text>Registry: {state.counts.listenerAcquire} acquire · {state.counts.listenerRelease} release · {state.counts.listenerStart} lần start · {state.counts.listenerStop} lần stop</Text><Text>Sự kiện bỏ qua: {state.droppedEvents}</Text></>}
 <Text style={{color:colors.secondaryText}}>Firestore reads/writes, listener ngoài registry, server, CPU, RAM và bytes: Chưa đo.</Text>
 {button('Xuất JSON',()=>void exportJson(),busy||!state||state.running)}
 {button('Sao chép JSON',()=>void copyJson(),busy||!state||state.running)}
 {!!notice&&<Text>{notice}</Text>}
 </View></BloomCard></View>;
}
