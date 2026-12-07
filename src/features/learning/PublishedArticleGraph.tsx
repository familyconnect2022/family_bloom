import React,{memo,useMemo,useState} from 'react';
import {Pressable,View,useWindowDimensions} from 'react-native';
import {WebView} from 'react-native-webview';
import {BloomText} from '../../components/ui/BloomText';
import {WEB_SPACE} from '../../theme/bloomUiTokens';
import {useA3Typography} from '../../appearance3/useAppearance3';
import {NativeFormula} from '../study/StudyFormula';
import {validGraph} from './familyDocument/graphCore.cjs';
import {graphExpressionTex} from './familyDocument/graphExpression.cjs';
import {NativePublishedGraphModal} from './familyDocument/FamilyEditorScreen';
import {publishedGraphSvg} from './professional/publishedGraphSvg';

type Colors={background:string;border:string;primaryText:string};
export const PublishedArticleGraph=memo(function PublishedArticleGraph({value,colors}:{value:unknown;colors:Colors}){
 const [open,setOpen]=useState(false),[width,setWidth]=useState(0);
 const {fontScale}=useWindowDimensions(),{scale}=useA3Typography();
 const textScale=scale/100;
 const graph=useMemo(()=>validGraph(value)?value:null,[value]);
 const foreground=colors.primaryText;
 const source=useMemo(()=>{
  if(!graph||!width)return null;
  const svg=publishedGraphSvg(graph,foreground,textScale*fontScale,width);
  const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>html,body{width:100%;height:100%;margin:0;overflow:hidden}svg{display:block;width:100%;height:100%}</style>${svg}`;
  return {html};
 },[graph,foreground,textScale,fontScale,width]);
 if(!graph)return <BloomText appearanceTone="secondaryText">Chưa hiển thị được đồ thị này.</BloomText>;
 const aligned=graph.align==='center'?'center':graph.align==='left'?'flex-start':'flex-end';
 return <View style={{width:`${graph.width}%`,alignSelf:aligned,marginVertical:WEB_SPACE.xs}}>
  <Pressable accessibilityRole="button" accessibilityLabel="Khảo sát đồ thị" onPress={()=>setOpen(true)}
   onLayout={e=>setWidth(Math.round(e.nativeEvent.layout.width))}
   style={{aspectRatio:graph.ratio,borderWidth:graph.border,borderColor:colors.border,borderRadius:graph.radius,overflow:'hidden',backgroundColor:colors.background}}>
   <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={{flex:1}}>{source&&<WebView
    source={source} style={{flex:1,backgroundColor:colors.background}} originWhitelist={['about:blank']}
    onShouldStartLoadWithRequest={request=>request.url==='about:blank'} javaScriptEnabled={false} allowFileAccess={false} scrollEnabled={false}/>}
   </View>
  </Pressable>
  {graph.expressions.map((curve,index)=><View key={index} style={{flexDirection:'row',alignItems:'center',gap:WEB_SPACE.xs}}>
   <View style={{width:WEB_SPACE.xs,aspectRatio:1,borderRadius:WEB_SPACE.xs,backgroundColor:curve.color}}/>
   <View style={{flex:1,minWidth:0}}><NativeFormula tex={graphExpressionTex(curve.expression)} display="inline" textScale={textScale}/></View>
  </View>)}
  {graph.caption!==''&&<BloomText style={{color:colors.primaryText}}>{graph.caption}</BloomText>}
  {open&&<NativePublishedGraphModal graph={graph} onClose={()=>setOpen(false)}/>}
 </View>;
});
