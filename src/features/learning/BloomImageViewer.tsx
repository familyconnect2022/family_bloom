import React, {forwardRef,useCallback,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {ActivityIndicator,Image,Modal,View} from 'react-native';
import {Gesture,GestureDetector,GestureHandlerRootView} from 'react-native-gesture-handler';
import {StatusBar} from 'expo-status-bar';
import {SafeAreaView} from 'react-native-safe-area-context';
import {BloomText} from '../../components/ui/BloomText';
import {BloomIconButton} from '../../components/ui/BloomButtonComponents';
import {WEB_SPACE} from '../../theme/bloomUiTokens';
import {useBloomMotionSetting} from '../../motion/BloomMotion';
import {useA3Theme} from '../../appearance3/useAppearance3';

import type {ArticlePhoto} from './articleImageSession';
export type ImageViewerHandle = {open:(index:number)=>void};
type Props = {photos:ArticlePhoto[];load:import('./articleReaderCache.cjs').ReaderLoad};

export const BloomImageViewer = forwardRef<ImageViewerHandle,Props>(function BloomImageViewer({photos,load},ref){
 const [index,setIndex]=useState<number|null>(null);
 const {colors,resolvedMode}=useA3Theme();
 const motion=useBloomMotionSetting();
 useImperativeHandle(ref,()=>({open:setIndex}),[]);
 const close=()=>setIndex(null);
 const move=(offset:number)=>setIndex(i=>i===null?null:Math.max(0,Math.min(photos.length-1,i+offset)));
 const photo=index===null?null:photos[index];
 if(!photo||index===null)return null;
 return <Modal visible animationType={motion.enabled?'fade':'none'} onRequestClose={close}>
  <GestureHandlerRootView style={{flex:1}}>
   <SafeAreaView style={{flex:1,backgroundColor:colors.background}} accessibilityViewIsModal>
    <StatusBar style={resolvedMode==='dark'?'light':'dark'}/>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:WEB_SPACE.sm}}>
     <BloomIconButton icon="close" accessibilityLabel="Đóng trình xem ảnh" onPress={close}/>
     <BloomText accessibilityLiveRegion="polite" appearanceTone="primaryText">{index+1} / {photos.length}</BloomText>
     <View style={{flexDirection:'row',gap:WEB_SPACE.xs}}>
      <BloomIconButton icon="chevron-back" accessibilityLabel="Ảnh trước" onPress={()=>move(-1)} disabled={index===0}/>
      <BloomIconButton icon="chevron-forward" accessibilityLabel="Ảnh sau" onPress={()=>move(1)} disabled={index===photos.length-1}/>
     </View>
    </View>
    <ViewerPhoto key={index} photo={photo} load={load} move={move}/>
   </SafeAreaView>
  </GestureHandlerRootView>
 </Modal>;
});

type Position={zoom:number;x:number;y:number};
const center:Position={zoom:1,x:0,y:0};
function ViewerPhoto({photo,load,move}:{photo:ArticlePhoto;load:Props['load'];move:(offset:number)=>void}){
 const {colors}=useA3Theme();
 const [src,setSrc]=useState(''),[failed,setFailed]=useState(false);
 const [position,setPosition]=useState(center);
 const current=useRef(center),panStart=useRef(center),pinchStart=useRef(center),pinching=useRef(false);
 const size=useRef({width:0,height:0,ratio:1});
 const alive=useRef(true),ticket=useRef(0);
 const read=useCallback(async(retry=false)=>{
  const token=++ticket.current;setFailed(false);
  try{const uri=await load(photo.mediaId,retry,1);if(alive.current&&ticket.current===token)setSrc(uri);}
  catch{if(alive.current&&ticket.current===token)setFailed(true);}
 },[load,photo.mediaId]);
 useEffect(()=>{const release=load.focus(photo.mediaId);alive.current=true;void read();return()=>{alive.current=false;release();};},[read,load,photo.mediaId]);
 const update=(next:Position)=>{
  const {width,height,ratio}=size.current;
  const imageWidth=Math.min(width,height*ratio)*next.zoom;
  const imageHeight=Math.min(height,width/ratio)*next.zoom;
  const bound=(n:number,overflow:number)=>Math.max(-overflow/2,Math.min(overflow/2,n));
  const value={zoom:next.zoom,x:bound(next.x,Math.max(0,imageWidth-width)),y:bound(next.y,Math.max(0,imageHeight-height))};
  current.current=value;
  setPosition(value);
 };
 const pinch=Gesture.Pinch().runOnJS(true)
  .onStart(()=>{pinching.current=true;pinchStart.current=current.current;})
  .onUpdate(e=>{const start=pinchStart.current;update({...start,zoom:Math.max(1,Math.min(4,start.zoom*e.scale))});})
  .onFinalize(()=>{pinching.current=false;});
 const pan=Gesture.Pan().runOnJS(true)
  .maxPointers(1)
  .onStart(()=>{panStart.current=current.current;})
  .onUpdate(e=>{const start=panStart.current;if(!pinching.current&&start.zoom>1)update({...start,x:start.x+e.translationX,y:start.y+e.translationY});})
  .onEnd(e=>{if(!pinching.current&&panStart.current.zoom===1&&current.current.zoom===1&&Math.abs(e.translationX)>50&&Math.abs(e.translationX)>Math.abs(e.translationY))move(e.translationX<0?1:-1);});
 const doubleTap=Gesture.Tap().numberOfTaps(2).runOnJS(true).onEnd((_,ok)=>{if(ok)update(current.current.zoom>1?center:{...center,zoom:2});});
 return <GestureDetector gesture={Gesture.Simultaneous(pinch,pan,doubleTap)}>
  <View style={{flex:1,overflow:'hidden',alignItems:'center',justifyContent:'center'}}
   onLayout={e=>{const {width,height}=e.nativeEvent.layout;size.current={...size.current,width,height};update(current.current);}}>
   {failed?<BloomIconButton icon="refresh" accessibilityLabel="Thử tải lại ảnh" onPress={()=>{setSrc('');void read(true);}}/>
    :!src?<ActivityIndicator accessibilityLabel="Đang tải ảnh" color={colors.primary}/>
    :<Image accessibilityLabel={photo.label} resizeMode="contain" source={{uri:src}}
     style={{width:'100%',height:'100%',transform:[{translateX:position.x},{translateY:position.y},{scale:position.zoom}]}}
     onLoad={e=>{const {width,height}=e.nativeEvent.source;if(width>0&&height>0)size.current.ratio=width/height;}}
     onError={()=>setFailed(true)}/>}
  </View>
 </GestureDetector>;
}
