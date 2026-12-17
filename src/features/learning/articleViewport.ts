import {createContext,useContext} from 'react';
import {View} from 'react-native';
import {nearViewport} from '../../media/articleReaderPolicy.cjs';
type Measure=(cb:(x:number,y:number,width:number,height:number)=>void)=>void;
type Entry={measure:Measure;load:()=>void;visible?:(value:boolean)=>void};
export function createArticleViewport(root:()=>View|null){
 const entries=new Set<Entry>();let frame:number|null=null,generation=0,disposed=false;
 const refresh=()=>{
  if(disposed||frame!==null||!entries.size)return;
  frame=requestAnimationFrame(()=>{
   frame=null;const host=root(),turn=++generation;if(!host)return;
   host.measureInWindow((x,y,width,height)=>{
    if(disposed||turn!==generation||width<=0||height<=0)return;
    const viewport={x,y,width,height};
    for(const entry of [...entries])entry.measure((x,y,width,height)=>{
     if(disposed||turn!==generation||!entries.has(entry))return;
     if(entry.visible){entry.visible(nearViewport({x,y,width,height},viewport,0));return;}
     if(nearViewport({x,y,width,height},viewport)){entries.delete(entry);entry.load();}
    });
   });
  });
 };
 return {refresh,watch(measure:Measure,visible:(value:boolean)=>void){
  const entry={measure,visible,load:()=>{}};entries.add(entry);refresh();
  return ()=>{entries.delete(entry);};
 },observe(measure:Measure,load:()=>void){const entry={measure,load};entries.add(entry);refresh();return()=>{entries.delete(entry);};},activate(){disposed=false;refresh();},dispose(){disposed=true;generation++;entries.clear();if(frame!==null){cancelAnimationFrame(frame);frame=null;}}};
}
export const ArticleViewportContext=createContext<ReturnType<typeof createArticleViewport>|null>(null);
export const useArticleViewport=()=>useContext(ArticleViewportContext);
