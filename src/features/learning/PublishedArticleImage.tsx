import React,{useMemo,useState} from 'react';
import {Image,ScrollView,View} from 'react-native';
import {BloomText as Text} from '../../components/ui/BloomText';
import {clamp,resolvedLayout,layoutPlan,imageGeometry,gridGeometry} from './articleImageGeometry.cjs';
type Colors={background:string;surface:string;primaryText:string;secondaryText:string};
type Asset=Record<string,any>;
export const imageAlignment=(asset:Asset)=>asset.align==='left'?'flex-start' as const:asset.align==='right'?'flex-end' as const:'center' as const;
export function PublishedImageFrame({asset,src,colors,groupHeight,fit,radius,onError}:{asset:Asset;src:string;colors:Colors;groupHeight?:number;fit?:'cover'|'contain';radius?:number;onError:()=>void}){
 const [width,setWidth]=useState(0),[naturalRatio,setNaturalRatio]=useState(4/3);
 const g=imageGeometry(asset,width||1,naturalRatio,groupHeight,fit);
 return <View onLayout={e=>setWidth(v=>Math.abs(v-e.nativeEvent.layout.width)<.5?v:e.nativeEvent.layout.width)} style={{width:'100%',height:width?g.height:groupHeight??120,overflow:'hidden',borderRadius:radius??clamp(asset.radius,0,24,8),backgroundColor:colors.background}}><View style={{position:'absolute',width:g.rw,height:g.rh,left:(g.width-g.rw)/2,top:(g.height-g.rh)/2,transform:[{rotate:g.rotation+'deg'}],overflow:'hidden'}}><View style={{position:'absolute',width:g.ww,height:g.wh,left:(g.rw-g.ww)/2,top:(g.rh-g.wh)/2,overflow:'hidden'}}><Image accessibilityLabel={String(asset.alt||asset.caption||'Ảnh bài viết')} source={{uri:src}} resizeMode="stretch" onLoad={e=>{const {width:w,height:h}=e.nativeEvent.source;if(w>0&&h>0)setNaturalRatio(w/h);}} onError={onError} style={{position:'absolute',width:g.iw,height:g.ih,left:g.ix,top:g.iy}}/></View></View></View>;
}
export function PublishedImageGroup({asset,colors,render}:{asset:Asset;colors:Colors;render:(item:Asset,index:number,height:number,fit:'cover'|'contain',radius:number)=>React.ReactNode}){
 const items=useMemo(()=>(Array.isArray(asset.items)?asset.items:[]).filter((x:unknown)=>x&&typeof x==='object').slice(0,20) as Asset[],[asset.items]);
 const [width,setWidth]=useState(0),[heights,setHeights]=useState<Record<number,number>>({});
 const layout=resolvedLayout(asset.layout,items.length),gap=clamp(asset.gap,0,20,8),fit=asset.fit==='cover'?'cover':'contain',radius=clamp(asset.radius,0,24,8),plan=useMemo(()=>layoutPlan(items.length,layout),[items.length,layout]);
 const baseHeight=clamp(width*.26,95,210,110),grid=gridGeometry(plan,width,Math.min(gap,width/24),baseHeight,heights);
 return <View onLayout={e=>{const w=e.nativeEvent.layout.width;setWidth(v=>Math.abs(v-w)<.5?v:w);}} style={{width:`${clamp(asset.width,20,100,100)}%`,maxWidth:'100%',alignSelf:imageAlignment(asset),marginVertical:8}}>{width>0&&items.length>0&&(layout==='album'?<ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{gap}}>{items.map((item,i)=><View key={i} style={{width:width*.76}}>{render(item,i,clamp(width*.5,140,320,180),fit,radius)}</View>)}</ScrollView>:<View style={{height:grid.height,position:'relative'}}>{items.map((item,i)=>{const tile=grid.tiles[i];return <View key={i} onLayout={e=>{const h=e.nativeEvent.layout.height;setHeights(old=>Math.abs((old[i]||0)-h)<.5?old:{...old,[i]:h});}} style={{position:'absolute',left:tile.left,top:tile.top,width:tile.width}}>{render(item,i,tile.frameHeight,fit,radius)}</View>;})}</View>)}{typeof asset.caption==='string'&&!!asset.caption&&<Text style={{color:colors.secondaryText,textAlign:'center',fontSize:13}}>{asset.caption}</Text>}</View>;
}
