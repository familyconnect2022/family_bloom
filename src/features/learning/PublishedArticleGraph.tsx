import React,{useMemo,useState} from 'react';
import {Pressable,View} from 'react-native';
import {WebView} from 'react-native-webview';
import {BloomText} from '../../components/ui/BloomText';
import {WEB_SPACE} from '../../theme/bloomUiTokens';
import {plot,survey,validGraph} from './familyDocument/graphCore.cjs';
import {omitExcludedSegments} from './familyDocument/graphExpression.cjs';
import {NativePublishedGraphModal} from './familyDocument/FamilyEditorScreen';
import {equalGraphScale,plotWidth,plotHeight} from './professional/graphViewport';

type Colors={background:string;border:string;primaryText:string};
export function PublishedArticleGraph({value,colors}:{value:unknown;colors:Colors}){
 const [open,setOpen]=useState(false);
 const snapshot=useMemo(()=>{
  if(!validGraph(value))return null;
  const g=equalGraphScale(value);
  const paths=omitExcludedSegments(g,plot(g),survey(g)).map((curve,i)=>
   '<path d="'+curve.path+'" stroke="'+curve.color+'" stroke-width="'+(value.expressions[i].strokeWidth??2)+'" fill="none"/>').join('');
  const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>html,body{width:100%;height:100%;margin:0;overflow:hidden}svg{display:block;width:100%;height:100%}</style><svg viewBox="0 0 ${plotWidth} ${plotHeight}">${paths}</svg>`;
  return {value,source:{html}};
 },[value]);
 if(!snapshot)return null;
 const g=snapshot.value;
 const aligned=g.align==='center'?'center':g.align==='left'?'flex-start':'flex-end';
 return <View style={{width:`${g.width}%`,alignSelf:aligned,marginVertical:WEB_SPACE.xs}}>
  <Pressable accessibilityRole="button" accessibilityLabel="Khảo sát đồ thị" onPress={()=>setOpen(true)}
   style={{aspectRatio:g.ratio,borderWidth:g.border,borderColor:colors.border,borderRadius:g.radius,overflow:'hidden',backgroundColor:colors.background}}>
   <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={{flex:1}}><WebView
    source={snapshot.source} style={{flex:1,backgroundColor:colors.background}} originWhitelist={['about:blank']}
    onShouldStartLoadWithRequest={request=>request.url==='about:blank'} javaScriptEnabled={false} allowFileAccess={false} scrollEnabled={false}/>
   </View>
  </Pressable>
  {g.caption!==''&&<BloomText style={{color:colors.primaryText}}>{g.caption}</BloomText>}
  {open&&<NativePublishedGraphModal graph={g} onClose={()=>setOpen(false)}/>}
 </View>;
}
