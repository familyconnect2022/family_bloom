import {runMomentFeedAudit} from './momentFeedAudit.cjs';
import {benchmarkMomentPage} from '../moments/momentsService';
import {cloudinaryImageThumbnail} from '../../components/media/MediaViewerProvider';
import {reading} from './reading.cjs';
import {tabSession} from './tabSession.cjs';
import {runOfflinePilot} from './offlinePilot.cjs';
import {runC10SyntheticAudit} from './c10SyntheticAudit.cjs';
import {useFocusEffect} from 'expo-router';
import {useCallback,useEffect,useState,useRef,useSyncExternalStore} from 'react';
import {View,Pressable,Image,AppState} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Clipboard from 'expo-clipboard';
import {BloomText as Text} from '../../components/ui/BloomText';
import {BloomCard,BloomSectionHeader} from '../../components/ui/BloomPageComponents';
import {useA3Theme} from '../../appearance3/useAppearance3';
import {WEB_SPACE,WEB_TYPE,BLOOM_UI} from '../../theme/bloomUiTokens';
import {start,stop,summary,report,mark,guidedCases,type InspectorSummary} from './dataInspector.cjs';
import {useAuth} from '../../context/AuthContext';
import {isVerifiedDeveloperAccount} from '../../constants/performanceTest';
import {nativeArticleRequest} from '../../features/learning/familyDocument/draftRequest';
import {validArticle} from '../../features/learning/articleContract';
import {createArticleReaderCache} from '../../features/learning/articleReaderCache.cjs';
import {articleImages,articlePhotos} from '../../features/learning/articleImageSession';
import {getCatalogFeed,createWarmReaderProbe} from '../../features/learning/articleCatalogSession.cjs';
import {runIntelligentReaderBenchmark} from './intelligentReaderBenchmark.cjs';
import {runReadOnlyDiagnostics,type DiagnosticResult} from './readOnlyDiagnostics.cjs';
import {autoTestController} from './autoTestController.cjs';
const cases=guidedCases;
// Previous audits always ran two first. Alternate the first limit per process.
let reverseNext=true;
function nextComparisonOrder(){const current=reverseNext;reverseNext=!current;return current;}

export function DataInspectorPanel(){
 const {user,activeFamilyId,learningSessionEpoch,authStatus,profileStatus,membershipStatus,singleSessionStatus}=useAuth();
 const scope=JSON.stringify([user?.uid,user?.emailVerified,activeFamilyId,learningSessionEpoch,authStatus,profileStatus,membershipStatus,singleSessionStatus]);
 return <ScopedInspector key={scope}/>;
}
function AuditElapsed(){
 const [start]=useState(()=>Date.now());
 const [seconds,setSeconds]=useState(0);
 useEffect(()=>{
  const timer=setInterval(()=>setSeconds(Math.max(0,Math.floor((Date.now()-start)/1000))),1000);
  return ()=>clearInterval(timer);
 },[start]);
 return <Text>Đã đo bước chuẩn bị {seconds} giây{seconds>=180?' · Đang đo lâu hơn dự kiến. Bạn có thể dừng chuỗi.':''}</Text>;
}
function ScopedInspector(){
 const {user,activeFamilyId,learningSessionEpoch,profileStatus,membershipStatus,singleSessionStatus}=useAuth();
 const eligible=isVerifiedDeveloperAccount(user)&&!!activeFamilyId&&!!learningSessionEpoch&&profileStatus==='ready'&&membershipStatus==='ready'&&(singleSessionStatus==='active'||singleSessionStatus==='off');
 const readingState=useSyncExternalStore(reading.subscribe,reading.snapshot,reading.snapshot);
 const [readMode,readCount]=readingState.split(':');
 const manualMode=useSyncExternalStore(tabSession.subscribe,tabSession.snapshot,tabSession.snapshot);
 const manual=eligible?tabSession.report():null;
 const beginManual=()=>{
  if(!eligible||locked.current||autoTestController.snapshot().running||summary()?.running)return;
  if(!tabSession.start())setNotice('Phiên đo chưa sẵn sàng.');
 };
 const nav=useSyncExternalStore(autoTestController.subscribe,autoTestController.snapshot,autoTestController.snapshot);
 const result=nav.report as null|{readerUI?:{status:string};auditParity?:{routeLatency:{samples:number;p50Ms:number|null;p95Ms:number|null};readiness:{observed:number;error:number}};navigation:{plannedSteps:number;steps:{tab:string;status:string;readiness?:{state?:string}}[];tabLatency:{p50Ms:number|null}}};
 const summary17=result?.auditParity;
 const comparison=(nav.report as {tabComparison?:{manual?:unknown;switchesOnly?:{route?:{p95Ms?:number|null}}}}|null)?.tabComparison;
 const live=useRef(true),locked=useRef(false),owner=useRef<string|null>(null);
 const [automatic,setAutomatic]=useState<{diagnostic:DiagnosticResult;inspector:ReturnType<typeof report>;platform:'android';imageProbe:'native-image-on-load'}|null>(null),[autoBusy,setAutoBusy]=useState(false),[step,setStep]=useState('');
 useEffect(()=>{live.current=true;return()=>{live.current=false;if(owner.current&&summary()?.runId===owner.current)stop();};},[]);
 // Mount the actual native Image, rather than relying on getSize for data URLs.
 // A retained inspector may still be mounted behind the current screen.
 const [visible,setVisible]=useState(false);
 const focused=useRef(false);
 const probeCounts=useRef({loaded:0,failed:0,timedOut:0,cancelled:0});
 const probeId=useRef(0),pending=useRef(new Map<number,{finish:(ok:boolean,reason?:'cancelled'|'timedOut')=>void}>());
 const [probeImages,setProbeImages]=useState<{id:number;uri:string}[]>([]);
 const decode=(uri:string)=>new Promise<void>((resolve,reject)=>{
  if(!live.current||!focused.current){reject(Error('PROBE_CANCELLED'));return;}
  const id=++probeId.current;
  const finish=(ok:boolean,reason?:'cancelled'|'timedOut')=>{
   if(!pending.current.has(id))return;
   probeCounts.current[ok?'loaded':(reason??'failed')]++;
   pending.current.delete(id);clearTimeout(timer);if(live.current)setProbeImages(old=>old.filter(v=>v.id!==id));if(ok)resolve();else reject(Error('IMAGE_PROBE_FAILED'));};
  const timer=setTimeout(()=>finish(false,'timedOut'),10000);pending.current.set(id,{finish});setProbeImages(old=>[...old,{id,uri}]);
 });
 const cancelProbes=useCallback(()=>{
  for(const entry of [...pending.current.values()])entry.finish(false,'cancelled');
 },[]);
 useFocusEffect(useCallback(()=>{
  focused.current=true;setVisible(true);
  return ()=>{focused.current=false;setVisible(false);cancelProbes();};
 },[cancelProbes]));
 useEffect(()=>{
  const sub=AppState.addEventListener('change',next=>{if(next!=='active')cancelProbes();});
  return ()=>sub.remove();
 },[cancelProbes]);
 const runAutomatic=async(intelligent=false,suite=false)=>{
  const batchTicket=autoTestController.snapshot().series;
  const launchValid=()=>batchTicket?.phase!=='running'||autoTestController.snapshot().series===batchTicket;
  if(!focused.current||!eligible||!user?.uid||!activeFamilyId||locked.current||autoTestController.snapshot().running||summary()?.running)return;
  probeCounts.current={loaded:0,failed:0,timedOut:0,cancelled:0};
  if(suite)reading.prepare();
  locked.current=true;setAutoBusy(true);setAutomatic(null);setNotice('');
  try{
   const suiteStartedAt=new Date().toISOString();
   if(!start('android','G1-T05A'))throw Error('RECORDER_BUSY');
   const id=summary()?.runId;if(!id)throw Error('RECORDER_MISSING');owner.current=id;
   const guard=()=>launchValid()&&focused.current&&live.current&&AppState.currentState==='active'&&summary()?.runId===id&&summary()?.running===true;
   const common={request:nativeArticleRequest(user.uid,activeFamilyId,{performanceTrace:true}),validArticle,photos:(root:any)=>articlePhotos(root).photos,guard,progress:setStep,decode};
   if(suite){
    const stages:unknown[]=[];
    let fixture:import('./nativeReaderAudit.cjs').ReaderFixture|undefined;
    const stage=async(name:string,work:()=>Promise<DiagnosticResult>)=>{
     if(!guard())throw Error('SCOPE_CHANGED');setStep(name);
     try{const diagnostic=await work();if(!guard())throw Error('SCOPE_CHANGED');stages.push({name,diagnostic});}
     catch{if(!guard())throw Error('SCOPE_CHANGED');stages.push({name,status:'FAIL',reason:'DIAGNOSTIC_FAILED'});}
    };
    await stage('c10-core-synthetic',()=>runC10SyntheticAudit({guard}));
    await stage('c11-offline-synthetic',()=>runOfflinePilot(guard));
    await stage('baseline',()=>runReadOnlyDiagnostics({...common,makeReader:articleImages}));
    const momentPage=()=>benchmarkMomentPage(activeFamilyId,user.uid);
    await stage('moments-preview',async()=>{
     setStep('G2-MOMENT-LIST');
     const {rows,timing}=await momentPage();
     if(!guard())throw Error('SCOPE_CHANGED');
     const urls=[...new Set(rows.flatMap(row=>row.media.filter(m=>m.type==='image').map(m=>m.thumbnailUrl||m.secureUrl))
      .filter(url=>url.startsWith('https://res.cloudinary.com/')&&url.includes('/image/upload/')))].slice(0,2);
     setStep('G2-MOMENT-IMAGES');
     const start=performance.now();
     const probes=await Promise.allSettled(urls.map(url=>decode(cloudinaryImageThumbnail(url))));
     if(!guard())throw Error('SCOPE_CHANGED');
     const loaded=probes.filter(p=>p.status==='fulfilled').length;
     return {kind:'bloom-read-only-diagnostic',schemaVersion:1,mode:'live-read-only',limits:{momentPage:18,images:2},cases:[
      {id:'G2-MOMENT-LIST',status:'MEASURED',durationMs:timing.totalMs,metrics:{...timing,imageCount:urls.length}},
      {id:'G2-MOMENT-IMAGES',status:!urls.length?'BLOCKED':loaded===urls.length?'MEASURED':'FAIL',durationMs:urls.length?Math.round(performance.now()-start):null,metrics:{imageCount:urls.length,loaded,semantics:'native thumbnail onLoad, cache possible'},...(!urls.length?{reason:'NO_IMAGE_FIXTURE'}:{})}
     ],unmeasured:['paint','wireBytes','billedReads']};
    });
    await stage('moments-feed-audit',()=>runMomentFeedAudit({guard,progress:setStep,read:async()=>(await momentPage()).timing}));
    await stage('intelligent-reader',()=>runIntelligentReaderBenchmark({...common,onFixture:value=>{fixture=value;},compareConcurrency:true,reverseOrder:nextComparisonOrder(),makeReader:(request,id,revision,warm,limit)=>createArticleReaderCache(request,id,revision,{mark,warm,limit}),makeProbe:()=>createWarmReaderProbe(getCatalogFeed(user.uid,activeFamilyId,'family'))}));
    if(!guard())return;stop();
    if(!autoTestController.start({benchmarkStages:stages,benchmarkInspector:{...report(),nativeProbeCounts:{...probeCounts.current}},fixture,suiteStartedAt}))throw Error('NAVIGATION_NOT_READY');
    return;
   }
   const diagnostic=intelligent?await runIntelligentReaderBenchmark({...common,compareConcurrency:true,reverseOrder:nextComparisonOrder(),makeReader:(request,id,revision,warm,limit)=>createArticleReaderCache(request,id,revision,{mark,warm,limit}),makeProbe:()=>createWarmReaderProbe(getCatalogFeed(user.uid,activeFamilyId,'family'))}):await runReadOnlyDiagnostics({...common,makeReader:articleImages});
   if(!guard())return;stop();setAutomatic({diagnostic,inspector:report(),platform:'android',imageProbe:'native-image-on-load'});setNotice('Đã đo xong. Sao chép JSON để gửi phân tích.');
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
 const series=nav.series;
 const seriesActive=series?.phase==='waiting'||series?.phase==='running';
 const seriesReady=visible&&eligible&&!nav.running&&!autoBusy;
 const launchRound=useRef(runAutomatic);
 useEffect(()=>{launchRound.current=runAutomatic;});
 useEffect(()=>{
  if(!series||series.phase!=='waiting'||!seriesReady||!visible)return;
  // Recorder ownership can change without notifying React. Recheck it at
  // launch time and leave unrelated recordings untouched on timeout.
  let disposed=false,retries=0;
  let timer:ReturnType<typeof setTimeout>;
  const attempt=()=>{
   if(disposed||!live.current||autoTestController.snapshot().series!==series)return;
   if(!focused.current||AppState.currentState!=='active'){autoTestController.stopSeries();return;}
   if(locked.current||summary()?.running){
    if(retries++<36){timer=setTimeout(attempt,250);return;}
    autoTestController.stopSeries();
    setNotice('Bộ ghi vẫn bận. Chuỗi đã dừng, bạn có thể tải các lượt đã đo.');
    return;
   }
   const ticket=autoTestController.claimSeries(series);
   if(!ticket)return;
   const finish=()=>autoTestController.finishLaunch(ticket);
   if(ticket.navigationOnly){
    try{autoTestController.start();}finally{finish();}
    return;
   }
   void launchRound.current(false,true).then(finish,finish);
  };
  timer=setTimeout(attempt,series.runs.length?1000:0);
  return ()=>{disposed=true;clearTimeout(timer);};
 },[series,seriesReady,visible]);
 if(visible&&eligible&&series&&seriesActive)return <BloomCard><View style={{gap:WEB_SPACE.sm}}>
 <Text>{series.endurance?'C30 · 24 giây mỗi tab':series.navigationOnly?'Chỉ chuyển tab':'Kiểm tra tổng hợp'} · Lượt {series.runs.length+1}/3</Text>
 {autoBusy&&<AuditElapsed key={series.runs.length}/>}
 <Text>{nav.running?'Đang chuyển màn hình '+nav.completed+'/'+nav.total:autoBusy?step:summary()?.running?'Đang chờ bộ ghi, tối đa 10 giây':'Đang chuẩn bị lượt đo'}</Text>
 <Text>Giữ ứng dụng ở phía trước và chờ đo xong.</Text>
 {button('Dừng chuỗi',()=>{autoTestController.stopSeries();cancelProbes();})}
 {!!probeImages.length&&<View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{flexDirection:'row',gap:WEB_SPACE.xs}}>{probeImages.map(v=><Image key={v.id} source={{uri:v.uri}} resizeMode="contain" style={{width:BLOOM_UI.button.standard,height:BLOOM_UI.button.standard}} onLoad={e=>{const s=e.nativeEvent.source;pending.current.get(v.id)?.finish(!!s&&s.width>0&&s.height>0);}} onError={()=>pending.current.get(v.id)?.finish(false)}/>)}</View>}
 </View></BloomCard>;

 const saveSeries=async()=>{
  const valid=()=>!!series&&live.current&&eligible&&series===autoTestController.snapshot().series;
  if(!valid()||busy)return;
  setBusy(true);
  try{
   const saf=FileSystem.StorageAccessFramework;
   const access=await saf.requestDirectoryPermissionsAsync();
   if(!access.granted||!valid())return;
   const uri=await saf.createFileAsync(access.directoryUri,'bloom-android-audit-'+Date.now()+'.json','application/json');
   if(!valid())return;
   await FileSystem.writeAsStringAsync(uri,JSON.stringify(series));
   if(valid())setNotice('Đã lưu báo cáo các lượt đo.');
  }catch{if(valid())setNotice('Chưa lưu được báo cáo. Hãy chọn lại thư mục.');}
  finally{if(live.current)setBusy(false);}
 };
 if(eligible&&readMode==='recording')return <BloomCard><View style={{gap:WEB_SPACE.sm}}>
 <Text>Đang đo trải nghiệm đọc · BLOOM TEST C24</Text>
 <Text>Mở bài 18 ảnh trong Nhà mình, đọc bình thường, thoát bài rồi quay lại đây. Tự dừng sau 10 phút hoặc khi vào nền.</Text>
 <Text>Đã ghi {readCount} lượt đọc.</Text>
 {button('Kết thúc và chạy Auto Test',()=>{reading.stop();void runAutomatic(false,true)},!Number(readCount)||!eligible||autoBusy||nav.running||!!state?.running)}
 {button('Chỉ kết thúc đo',()=>{reading.stop()},false)}
 </View></BloomCard>;
 if(eligible&&manualMode==='running')return <BloomCard><View style={{gap:WEB_SPACE.sm}}>
 <Text style={{fontSize:WEB_TYPE.cardTitle}}>Đang đo thao tác chuyển tab</Text><Text>Quay lại thanh tab và bấm chuyển như bình thường. Sau đó trở lại đây để kết thúc. Tự dừng khi ứng dụng vào nền hoặc sau 5 phút. Chỉ lưu trong bộ nhớ.</Text>
 {button('Kết thúc và chạy Auto Test',()=>{tabSession.stop();void runAutomatic(false,true);})}
 {button('Chỉ kết thúc đo',()=>tabSession.stop())}
 </View></BloomCard>;
 return <View style={{gap:WEB_SPACE.xs}}><BloomSectionHeader title="Bloom Data Inspector" subtitle="G1 · bản đo thử nghiệm, không gửi dữ liệu lên server"/><BloomCard><View style={{gap:WEB_SPACE.xs,padding:WEB_SPACE.sm}}>
 <Text style={{fontSize:WEB_TYPE.cardTitle}}>Bloom Auto Test 2.0</Text>
 <Text style={{color:colors.secondaryText}}>C25 · Đo bài viết, ảnh, 5 tab × 5 vòng, Góc học tập, Vườn tri thức và Thông báo. Khi có bài phù hợp, ứng dụng tự mở và cuộn bài hai lần. Thời gian xác nhận đường dẫn và thời gian tab hoạt động được tách riêng. Chưa đo lúc màn hình vẽ xong.</Text>
 <Text>Đo khi tự bấm tab. Kết thúc và chạy Auto Test để gộp kết quả vào một JSON.</Text>
 {eligible&&!nav.running&&!autoBusy&&reading.requested()&&reading.report()?.manual.map((r,i)=><Text key={'manual'+i}>Tự đọc {i+1} · Mở {r.openMs} ms · Ảnh đầu {r.firstImageMs??'—'} ms · Sẵn sàng khi cuộn tới {r.readyAtEntry}/{r.visible}</Text>)}
 {eligible&&!nav.running&&!autoBusy&&reading.requested()&&reading.report()?.automatic.map((r,i)=><Text key={'auto'+i}>Tự động {i+1} · Mở {r.openMs} ms · Ảnh đầu {r.firstImageMs??'—'} ms · Sẵn sàng khi cuộn tới {r.readyAtEntry}/{r.visible}</Text>)}
 <Text>C25 · BLOOM TEST C25 · 18 ảnh</Text>
 <Text>Đọc tự nhiên rồi quay lại đây để so với Auto Test trong một JSON. Chỉ lưu số liệu trong phiên.</Text>
 {button('Bắt đầu đo trải nghiệm đọc',()=>{reading.start()},!eligible||autoBusy||nav.running||!!state?.running)}
 {readMode==='empty'&&<Text>Chưa ghi được bài. Kiểm tra tên, số ảnh và phạm vi Nhà mình.</Text>}
 {readMode==='saved'&&<Text>Đã ghi {readCount} lượt. Auto Test sẽ kiểm tra cùng phiên bản bài.</Text>}
 {readMode==='idle'&&button('Chỉ chạy Auto Test bài C24',()=>{reading.start(true);void runAutomatic(false,true)},!eligible||autoBusy||nav.running||!!state?.running)}
 {reading.requested()&&button('Bỏ ghim và xóa lượt đọc trong bộ đo',()=>{reading.reset()},!eligible||autoBusy||nav.running||!!state?.running)}
  {button('Bắt đầu đo thao tác của tôi',beginManual,!eligible||autoBusy||nav.running||!!state?.running)}
 {manual&&<Text>Đã ghi {manual.summary.attempted} lượt · Xác nhận {manual.summary.route.samples} · P50 {manual.summary.route.p50Ms??'—'} ms · P95 {manual.summary.route.p95Ms??'—'} ms</Text>}
 {manual&&comparison?.manual===manual&&<Text>Auto Test · P95 chuyển tab sau lượt vào đầu tiên {comparison?.switchesOnly?.route?.p95Ms??'—'} ms</Text>}
 {manual&&button('Sao chép JSON thao tác',()=>{void Clipboard.setStringAsync(JSON.stringify(manual,null,2)).then(()=>setNotice('Đã sao chép JSON.')).catch(()=>setNotice('Chưa sao chép được.'));})}
 <Text>Mỗi lượt gồm bài kiểm tra tổng hợp và 28 bước chuyển màn hình. Kết quả được gộp vào một tệp JSON.</Text>
 <Text>C30 cần bài BLOOM TEST C24 có 18 ảnh. Giữ màn hình sáng và ứng dụng ở phía trước. Ba lượt gồm 30 phút ở các tab, cộng thời gian đo và đọc. Chuyển ứng dụng để dừng.</Text>
 {button('C30 · Đọc và kiểm tra độ bền',()=>{if(locked.current||summary()?.running||!autoTestController.beginSeries(false,true))setNotice('Phiên chưa sẵn sàng.');},!seriesReady||busy||readMode!=='idle')}
 {button('Chạy tự động 3 lượt',()=>{if(locked.current||summary()?.running||!autoTestController.beginSeries())setNotice('Phiên chưa sẵn sàng.');},!seriesReady||busy)}
 {button('Chỉ chuyển tab · 3 lượt × 25 bước',()=>{if(locked.current||summary()?.running||!autoTestController.beginSeries(true))setNotice('Phiên chưa sẵn sàng.');},!seriesReady||busy)}
 {eligible&&series&&<View style={{gap:WEB_SPACE.xs}}>
 <Text>{series.endurance?'C30 · 24 giây mỗi tab':series.navigationOnly?'Chỉ chuyển tab':'Tổng hợp'} · {series.phase==='complete'?'Đã đo đủ 3 lượt':'Đo chưa đầy đủ'} · {series.runs.length}/3 báo cáo</Text>
 {series.runs.length>0&&button('Lưu JSON các lượt đo',()=>void saveSeries(),busy||nav.running||autoBusy)}
 </View>}
 {button(nav.running?'Đang chuyển tab '+nav.completed+'/'+nav.total:autoBusy?'Đang đo: '+step:'Chạy Auto Test 2.0',()=>void runAutomatic(false,true),!eligible||autoBusy||nav.running||!!state?.running)}
 {button('Chỉ kiểm thử chuyển tab',()=>{if(!autoTestController.start())setNotice('Chưa thể bắt đầu chuyển tab.');},!eligible||autoBusy||nav.running||!!state?.running)}
 {nav.running&&button('Dừng chuyển tab',()=>autoTestController.cancel())}
 {eligible&&result&&summary17&&<View>
  <Text>Đường dẫn {summary17.routeLatency.samples}/25 · p50 {summary17.routeLatency.p50Ms??'—'} ms · p95 {summary17.routeLatency.p95Ms??'—'} ms</Text>
  <Text>Tab hoạt động p50 {result.navigation.tabLatency.p50Ms??'—'} ms</Text>
  {result.navigation.plannedSteps===28&&<Text>Ghi nhận trạng thái {summary17.readiness.observed}/28 · Báo lỗi {summary17.readiness.error}</Text>}
  {result.readerUI&&<Text>Đọc và cuộn bài hai lượt · {result.readerUI.status}</Text>}
  {result.navigation.steps.slice(25).map(s=><Text key={s.tab}>{s.tab==='learning'?'Góc học tập':s.tab==='garden'?'Vườn tri thức':'Thông báo'} · {s.readiness?.state??s.status}</Text>)}
 </View>}
 {nav.report!==null&&eligible&&button('Sao chép JSON Auto Test 2.0',()=>{void Clipboard.setStringAsync(JSON.stringify(nav.report,null,2)).then(()=>setNotice('Đã sao chép JSON.'),()=>setNotice('Không thể sao chép JSON.'));})}
 <Text style={{fontSize:WEB_TYPE.cardTitle}}>Benchmark riêng G2</Text>
 <Text style={{color:colors.secondaryText}}>Đọc bài, tải tối đa 3 ảnh, mở lại 5 lần, danh sách bản nháp. Không sửa hay xóa dữ liệu. G2.5 đo cùng bài với giới hạn 2 và 3, cache cô lập; thứ tự thay đổi theo lượt, chưa đo toàn giao diện.</Text>
 {button(autoBusy?'Đang kiểm thử: '+step:'G2.5 · Binary Reader 2/3 Cold/Warm',()=>void runAutomatic(true),!eligible||autoBusy||nav.running||!!state?.running)}
 {button('G1 · Chạy baseline độc lập',()=>void runAutomatic(false),!eligible||autoBusy||nav.running||!!state?.running)}
 {!!probeImages.length&&<View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{flexDirection:'row',gap:WEB_SPACE.xs}}>{probeImages.map(v=><Image key={v.id} source={{uri:v.uri}} resizeMode="contain" style={{width:BLOOM_UI.button.standard,height:BLOOM_UI.button.standard}} onLoad={e=>{const s=e.nativeEvent.source;pending.current.get(v.id)?.finish(!!s&&s.width>0&&s.height>0);}} onError={()=>pending.current.get(v.id)?.finish(false)}/>)}</View>}
 {automatic&&<>{automatic.diagnostic.cases.filter(c=>!c.id.startsWith('AW-')).map(c=><Text key={c.id}>{c.id} · {c.status} · {c.durationMs??'—'} ms</Text>)}<Text>Ca chưa hỗ trợ: {automatic.diagnostic.cases.filter(c=>c.status==='BLOCKED').length}</Text></>}
 {button('Sao chép JSON tự động',()=>void copyAutomatic(),!automatic||autoBusy||nav.running||!eligible)}
 <Text style={{fontSize:WEB_TYPE.cardTitle}}>Đo thủ công</Text>
 <Text style={{color:colors.secondaryText}}>G1.2 · Đo từng hành động API, lỗi, cache ảnh và registry listener.</Text>
 {cases.map((c,n)=><View key={c.id}>{button((index===n?'✓ ':'')+c.title,()=>setIndex(n),autoBusy||nav.running||!!state?.running)}</View>)}
 <Text style={{color:colors.secondaryText}}>{cases[index].id} · {cases[index].hint}</Text>
 {button('Bắt đầu đo',()=>{setNotice(start('android',cases[index].id)?'Đang đo. Rời Cài đặt để thử, sau đó quay lại.':'Không thể bắt đầu.');setState(summary());},autoBusy||nav.running||!!state?.running)}
 {button('Kết thúc đo',()=>{stop();setState(summary());setNotice('Đã kết thúc.');},autoBusy||nav.running||!state?.running)}
 <Text>{state?state.scenarioId+' · '+(state.running?'Đang đo':'Đã kết thúc')+' · '+Math.round(state.durationMs/1000)+' giây':'Chưa bắt đầu'}</Text>
 {state&&<><Text>API: {state.counts.apiAttempt} lần thử · {state.counts.apiResponse} phản hồi · {state.counts.apiTransportError} lỗi transport · {state.counts.apiFailed} thất bại</Text><Text>Ảnh: {state.counts.imageCacheReuse} dùng lại · {state.counts.imageCacheMiss} miss · {state.counts.imageRetry} retry</Text><Text>Registry: {state.counts.listenerAcquire} acquire · {state.counts.listenerRelease} release · {state.counts.listenerStart} lần start · {state.counts.listenerStop} lần stop</Text><Text>Sự kiện bỏ qua: {state.droppedEvents}</Text></>}
 <Text style={{color:colors.secondaryText}}>Firestore reads/writes, listener ngoài registry, server, CPU, RAM và bytes: Chưa đo.</Text>
 {button('Xuất JSON',()=>void exportJson(),autoBusy||nav.running||busy||!state||state.running)}
 {button('Sao chép JSON',()=>void copyJson(),autoBusy||nav.running||busy||!state||state.running)}
 {!!notice&&<Text>{notice}</Text>}
 </View></BloomCard></View>;
}
