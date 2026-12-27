import {sha256,seal} from './bcs-core.mjs';
const image='iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAAaklEQVR4nNXUuQ0AIQxEUXdJpTRDM5AQcdmG8Wg3cMh/EpeUnCRyQuOfBGqfEKAOAwXGuBl5iZuQ17iKIOJHBBXfIsj4EkHHJ4QOhG8R5ZAp15Ty0ChfhYaoa63ACjGt8wDijd8A7vk/0ADYePkJR0a8ZwAAAABJRU5ErkJggg==';
const asset=sha256(image);
export function fixture(kind='rose'){
 const s=kind==='gold'?{background:'#651d35',foreground:'#f8dfa2',border:'#be9a50',radius:22,padding:16,gap:8}:kind==='olive'?{background:'#365d46',foreground:'#ffffff',border:'#365d46',radius:4,padding:12,gap:8}:{background:'#aa5379',foreground:'#ffffff',border:'#c994aa',radius:8,padding:12,gap:8};
 const art=id=>({id,type:'art',asset,size:20}),title={id:'title',type:'title'};
 return {kind:'bloom-bcs-test',schemaVersion:1,classes:{primary:s},components:{'button.primary':{kind:'button',classId:'primary',tree:{id:'root',type:'row',children:kind==='gold'?[art('left'),title,art('right')]:kind==='olive'?[title]:[art('left'),title]}}},assets:kind==='olive'?{}:{[asset]:image}};
}
export const initial=()=>seal(fixture(),0);
