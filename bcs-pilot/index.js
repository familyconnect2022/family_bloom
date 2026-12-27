import React,{useEffect,useMemo,useRef,useState} from 'react';
import {registerRootComponent} from 'expo';
import {AccessibilityInfo,ActivityIndicator,Animated,AppState,Image,Modal,Pressable,ScrollView,StyleSheet,Text,TextInput,View,useWindowDimensions} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import Svg,{G,Path,Rect,Ellipse,Image as SVGImage,Defs,ClipPath,LinearGradient,RadialGradient,Stop} from 'react-native-svg';
import {initial} from './bcs-fixtures.mjs';
import {plan,visualTree} from './bcs-core.mjs';
import {connect,parsePair} from './bcs-live.mjs';
// Isolated Test entry; all interactions are local except design-only GET.
const tags={svg:Svg,g:G,path:Path,rect:Rect,ellipse:Ellipse,image:SVGImage,defs:Defs,clipPath:ClipPath,linearGradient:LinearGradient,radialGradient:RadialGradient,stop:Stop};
function vector(n,key){
 const Tag=tags[n.tag],attrs={...n.attrs};
 if(n.tag==='image')attrs.href={uri:attrs.href};
 return <Tag key={key} {...attrs}>{n.children.map((c,i)=>vector(c,i))}</Tag>;
}
function Decoration({p,w,h}){
 const pulse=useRef(new Animated.Value(1)).current,[motion,setMotion]=useState(false);
 const scene=useMemo(()=>p.layers?.length&&w>0&&h>0?visualTree(p,Math.min(w,2048),Math.min(h,1024),'bcs-native'):null,[p,w,h]);
 useEffect(()=>{
  let mounted=true;const update=v=>{if(mounted)setMotion(!v&&AppState.currentState==='active');};
  const check=()=>AccessibilityInfo.isReduceMotionEnabled().then(update).catch(()=>update(true));check();
  const a=AccessibilityInfo.addEventListener('reduceMotionChanged',update),b=AppState.addEventListener('change',check);
  return ()=>{mounted=false;a.remove();b.remove();};
 },[]);
 const duration=p.animation?.duration,min=p.animation?.minOpacity;
 useEffect(()=>{
  pulse.setValue(1);if(!motion||!duration)return;
  const loop=Animated.loop(Animated.sequence([Animated.timing(pulse,{toValue:min,duration:duration/2,useNativeDriver:true}),Animated.timing(pulse,{toValue:1,duration:duration/2,useNativeDriver:true})]));loop.start();
  return ()=>{loop.stop();pulse.setValue(1);};
 },[motion,duration,min,pulse]);
 return scene?<Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,{opacity:pulse,transform:[{scale:p.style.scale??1}]}]}>{vector(scene,'root')}</Animated.View>:null;
}
function Preview({active,cid,dark,disabled,loading,selected,width,onPress}){
 const [pressed,setPressed]=useState(false),[focused,setFocused]=useState(false),[bounds,setBounds]=useState({width:0,height:0});
 const p=useMemo(()=>plan(active,cid,dark?'dark':'light',[...(pressed?['pressed']:[]),...(focused?['focus']:[]),...(disabled?['disabled']:[]),...(loading?['loading']:[]),...(selected?['selected']:[])]),[active,cid,dark,pressed,focused,disabled,loading,selected]);
 const s=p.style,v2=!!p.layers;
 return <Pressable accessibilityRole="button" accessibilityLabel="Xác nhận" accessibilityState={{disabled:disabled||loading,busy:loading,selected}} disabled={disabled||loading} onPress={onPress} onPressIn={()=>setPressed(true)} onPressOut={()=>setPressed(false)} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
  onLayout={e=>{const {width,height}=e.nativeEvent.layout;setBounds(old=>old.width===width&&old.height===height?old:{width,height});}}
  style={[styles.target,{width,minHeight:s.minHeight||48,backgroundColor:v2&&p.layers.some(n=>n.region==='surface')?'transparent':s.background,borderColor:v2?'transparent':s.border,borderWidth:v2?0:2,borderRadius:s.radius,padding:s.padding,gap:s.gap,opacity:disabled&&(s.opacity??1)===1 ? .5 : s.opacity??1}]}>
 <Decoration p={p} w={bounds.width} h={bounds.height}/>
 <View pointerEvents="none" accessible={false} style={{flexDirection:'row',flexWrap:'wrap',flexShrink:1,alignItems:'center',justifyContent:'center',gap:s.gap,transform:[{scale:s.scale??1}]}}>{p.nodes.map(n=>n.type==='icon'?<Text key={n.id} accessible={false} style={[styles.label,{color:s.foreground}]}>✦</Text>:n.type==='loading'?(loading?<ActivityIndicator key={n.id} accessible={false} color={s.foreground}/>:null):n.type==='title'?<Text key={n.id} style={[styles.label,{color:s.foreground}]}>Xác nhận</Text>:<Image key={n.id} accessible={false} source={{uri:n.uri}} style={{width:n.size,height:n.size}} resizeMode="contain"/>)}</View>
 </Pressable>;
}
function Control({label,onPress,disabled=false,primary=false}){return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.control,primary&&styles.primary,disabled&&styles.muted]}><Text style={primary?styles.white:styles.ink}>{label}</Text></Pressable>;}
function App(){
 const [active,setActive]=useState(initial),[pairing,setPairing]=useState(''),[state,setState]=useState('Offline'),[status,setStatus]=useState('Dữ liệu mẫu · Chỉ đọc'),[count,setCount]=useState(0),[draft,setDraft]=useState(''),[disabled,setDisabled]=useState(false),[loading,setLoading]=useState(false),[selected,setSelected]=useState(false),[dark,setDark]=useState(false),[size,setSize]=useState('auto'),[cid,setCid]=useState('button.primary'),[dialog,setDialog]=useState(''),[session,setSession]=useState(false),[expiry,setExpiry]=useState(null),[diag,setDiag]=useState(false);
 const stop=useRef(null),firstReady=useRef(false),{width}=useWindowDimensions(),cap=Math.min(680,width)-64;
 const reset=(s='Offline',m='Dữ liệu mẫu · Chỉ đọc')=>{stop.current?.();stop.current=null;setActive(initial());setPairing('');setDraft('');setCount(0);setCid('button.primary');setDisabled(false);setLoading(false);setSelected(false);setExpiry(null);setSession(false);setState(s);setStatus(m);};
 useEffect(()=>()=>stop.current?.(),[]);
 const start=()=>{
  if(stop.current)return;
  const raw=pairing;setPairing('');
  try{
   const p=parsePair(raw);firstReady.current=false;setSession(true);setExpiry(p.expiresAt);setState('Đang kết nối');setStatus('Đang kiểm tra thiết kế…');
   stop.current=connect({pair:p,initial:active,visible:()=>AppState.currentState==='active',onValue:setActive,onStatus:(s,r)=>{
    if(s==='denied'||s==='expired')reset(s==='expired'?'Hết hạn':'Offline',s==='expired'?'Mã đã hết hạn. Hãy tạo mã mới.':'Mã bị từ chối hoặc thu hồi. Hãy tạo mã mới.');
    else if(s==='ready'){setState('Online');setStatus('Đã đồng bộ · Chỉ đọc');if(!firstReady.current){firstReady.current=true;setDialog(old=>old==='connection'?'':old);}}
    else{setState('Offline');setStatus(({network:'Không liên lạc được với Bloom Theme',timeout:'Quá thời gian chờ',invalid:'Gói thiết kế không hợp lệ'})[r]||'Bloom Theme trả về '+(r||'lỗi')); }
   }});
  }catch(e){setState(e.message==='expired'?'Hết hạn':'Offline');setStatus(e.message==='expired'?'Mã đã hết hạn. Hãy tạo mã mới.':'Mã không hợp lệ. Hãy sao chép toàn bộ mã từ Bloom Theme Test.');}
 };
 const currentCid=Object.hasOwn(active.design.components,cid)?cid:'button.primary',p=plan(active,currentCid,dark?'dark':'light');
 const close=()=>{setPairing('');setDialog('');};
 return <SafeAreaView style={styles.shell}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
 <View style={styles.header}><View style={styles.headerText}><Text style={styles.heading}>Bloom Android Test</Text><Text accessibilityLiveRegion="polite" style={state==='Online'?styles.online:styles.secondary}>{state==='Online'?'● ':'○ '}{state}</Text></View><Control primary label={session?'Quản lý':'Kết nối'} onPress={()=>setDialog('connection')}/></View>
 <Text accessibilityLiveRegion="polite" style={styles.secondary}>{status}</Text>
 <View style={styles.card}><Text style={styles.label}>Thành phần</Text><Control label={currentCid+' ▾'} onPress={()=>setDialog('components')}/>
 <View style={[styles.stage,dark&&styles.dark]}>
 <Preview active={active} cid={currentCid} dark={dark} disabled={disabled} loading={loading} selected={selected} width={Math.max(48,size==='auto'?cap-24:Math.min(Number(size),cap-24))} onPress={()=>setCount(v=>v+1)}/>
 <Text style={dark?styles.white:styles.secondary}>{count} lần bấm{count?' (cục bộ)':''}</Text></View>
 <Text style={styles.label}>Chiều rộng</Text><View style={styles.row}>{['auto','120','240','360'].map(v=><Control key={v} primary={size===v} label={v==='auto'?'Tự động':v} onPress={()=>setSize(v)}/>)}</View>
 <View style={styles.row}><Control primary={disabled} label="Vô hiệu hóa" onPress={()=>setDisabled(v=>!v)}/><Control primary={dark} label="Nền tối" onPress={()=>setDark(v=>!v)}/><Control primary={loading} label="Đang tải" onPress={()=>setLoading(v=>!v)}/><Control primary={selected} label="Đã chọn" onPress={()=>setSelected(v=>!v)}/></View>
 <Text style={styles.label}>Nhập thử trên máy</Text><TextInput value={draft} onChangeText={setDraft} style={styles.input} placeholder="Nhập nội dung..." accessibilityLabel="Nhập thử trên máy"/>
 <Control label={diag?'Ẩn chẩn đoán':'Chẩn đoán'} onPress={()=>setDiag(v=>!v)}/>{diag&&<Text style={styles.secondary}>Revision {active.revision} · Schema {active.design.schemaVersion} · {p.nodeCount} render node</Text>}
 </View></ScrollView>
 <Modal visible={!!dialog} transparent animationType="fade" onRequestClose={close}><SafeAreaView style={styles.overlay}><View accessibilityViewIsModal style={styles.modal}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalContent}>
 <View style={styles.header}><Text style={styles.heading}>{dialog==='connection'?'Bloom Theme':'Thành phần'}</Text><Control label="Đóng" onPress={close}/></View>
 {dialog==='connection'?<><Text accessibilityLiveRegion="polite" style={styles.secondary}>{status}</Text>{session?<><Text>Hết hạn lúc {expiry?new Date(expiry).toLocaleString('vi-VN'):''}</Text><Control label="Ngắt kết nối" primary onPress={()=>{reset();close();}}/></>:<><Text style={styles.label}>Mã kết nối chỉ đọc</Text><TextInput style={[styles.input,{minHeight:112,textAlignVertical:'top'}]} placeholder="Dán toàn bộ mã từ Bloom Theme" value={pairing} onChangeText={setPairing} multiline maxLength={2048} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Mã kết nối chỉ đọc"/><Control primary label="Kết nối" onPress={start}/></>}</>:Object.keys(active.design.components).map(id=><Control key={id} label={(currentCid===id?'✓ ':'')+id} onPress={()=>{setCid(id);close();}}/>)}
 </ScrollView></View></SafeAreaView></Modal></SafeAreaView>;
}
const colors={surface:'#f1f5f0',paper:'#ffffff',ink:'#203a31',muted:'#173f33',brand:'#276349',line:'#d6e2da',edge:'#93ae9e'};
const styles=StyleSheet.create({shell:{flex:1,backgroundColor:colors.surface},content:{width:'100%',maxWidth:720,alignSelf:'center',paddingHorizontal:16,paddingVertical:24,gap:16},header:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:12},headerText:{flexShrink:1,gap:4},heading:{fontSize:21,fontWeight:'700',color:colors.ink},secondary:{fontSize:14,color:colors.muted},online:{fontSize:14,color:colors.brand,fontWeight:'700'},white:{color:colors.paper,fontSize:16,fontWeight:'600'},ink:{color:colors.ink,fontSize:16,fontWeight:'600'},card:{backgroundColor:colors.paper,borderWidth:1,borderColor:colors.line,borderRadius:20,padding:16,gap:16},label:{fontSize:16,fontWeight:'600',color:colors.ink,flexShrink:1},input:{borderWidth:1,borderColor:colors.edge,borderRadius:12,padding:12,minHeight:48,color:colors.ink,fontSize:16},control:{backgroundColor:colors.paper,borderWidth:1,borderColor:colors.edge,borderRadius:16,paddingHorizontal:12,paddingVertical:8,minWidth:48,minHeight:48,justifyContent:'center',alignItems:'center'},primary:{backgroundColor:colors.brand,borderColor:colors.brand},muted:{opacity:.5},target:{minHeight:48,maxWidth:'100%',borderWidth:2,flexDirection:'row',alignItems:'center',justifyContent:'center',flexWrap:'wrap'},stage:{minHeight:192,padding:12,gap:16,alignItems:'center',justifyContent:'center',backgroundColor:colors.surface,borderRadius:12},dark:{backgroundColor:colors.ink},row:{flexDirection:'row',flexWrap:'wrap',gap:12},overlay:{flex:1,backgroundColor:'#102e2899',justifyContent:'center',padding:16},modal:{width:'100%',maxWidth:480,maxHeight:'95%',backgroundColor:colors.paper,borderRadius:20,alignSelf:'center'},modalContent:{padding:16,gap:16}});
function Root(){return <SafeAreaProvider><App/></SafeAreaProvider>;}
registerRootComponent(Root);
