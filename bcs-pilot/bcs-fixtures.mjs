import {sha256,seal} from './bcs-core.mjs';
const image='iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAAaklEQVR4nNXUuQ0AIQxEUXdJpTRDM5AQcdmG8Wg3cMh/EpeUnCRyQuOfBGqfEKAOAwXGuBl5iZuQ17iKIOJHBBXfIsj4EkHHJ4QOhG8R5ZAp15Ty0ChfhYaoa63ACjGt8wDijd8A7vk/0ADYePkJR0a8ZwAAAABJRU5ErkJggg==';
const asset=sha256(image);
export function fixture(kind='rose'){
 const s=kind==='gold'?{background:'#651d35',foreground:'#f8dfa2',border:'#be9a50',radius:22,padding:16,gap:8}:kind==='olive'?{background:'#365d46',foreground:'#ffffff',border:'#365d46',radius:4,padding:12,gap:8}:{background:'#aa5379',foreground:'#ffffff',border:'#c994aa',radius:8,padding:12,gap:8};
 const art=id=>({id,type:'art',asset,size:20}),title={id:'title',type:'title'};
 return {kind:'bloom-bcs-test',schemaVersion:1,classes:{primary:s},components:{'button.primary':{kind:'button',classId:'primary',tree:{id:'root',type:'row',children:kind==='gold'?[art('left'),title,art('right')]:kind==='olive'?[title]:[art('left'),title]}}},assets:kind==='olive'?{}:{[asset]:image}};
}
export const initial=()=>seal(fixture(),0);

// Reusable reference classes: vector double border and corner-preserving artwork.
export function royal(){
 const base=fixture('gold'),c=base.components['button.primary'];
 const shape=(id,geometry,fill,more={})=>({id,type:'shape',geometry,fill,...more});
 return {...base,schemaVersion:2,classes:{
 'velvet':{style:{background:'#45101A',foreground:'#F7EBD8',border:'#C8A252',radius:4,padding:14,gap:10,minHeight:56},regions:{
 surface:[shape('velvet',{type:'notched',corner:8},{type:'linear',angle:90,stops:[{at:0,color:'#701F3D'},{at:.5,color:'#501421'},{at:1,color:'#320B13'}]})]}},
 'royal.frame':{extends:['velvet'],regions:{frame:[shape('frame',{type:'notched',corner:8},'none',{strokes:[{color:'#BA9147',width:2,inset:0},{color:'#F1D298',width:1,inset:4}]})]},modes:{dark:{style:{foreground:'#FFF4E1'}}},states:{pressed:{style:{scale:.98}},disabled:{style:{opacity:.45}},focus:{regions:{accent:[shape('focus',{type:'notched',corner:8},'none',{strokes:[{color:'#FFFFFF',width:1,inset:7}]})]}}}}
 },components:{'button.primary':{kind:'button',classIds:['royal.frame'],tree:c.tree}}};
}
