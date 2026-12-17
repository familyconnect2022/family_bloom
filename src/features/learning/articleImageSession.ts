import {createArticleReaderCache} from './articleReaderCache.cjs';
import type {BinaryImage} from '../../media/nativeArticleBinary.cjs';
import type {WarmReaderHandle} from './articleCatalogSession.cjs';
import {mark} from '../../services/performance/dataInspector.cjs';
type ContentNode={type:string;attrs?:Record<string,any>;content?:ContentNode[]};
type Request=(body:Record<string,unknown>)=>Promise<{dataUrl?:unknown;imageBytes?:BinaryImage}>;
export type ArticlePhoto={mediaId:string;label:string};

const validId=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export const imageLabel=(asset:Record<string,any>)=>String(asset.alt||asset.caption||'Ảnh bài viết');

export function articlePhotos(root:ContentNode){
 const photos:ArticlePhoto[]=[],indexByAsset=new Map<object,number>();
 const add=(asset:Record<string,any>)=>{
  if(!validId(asset?.mediaId))return;
  indexByAsset.set(asset,photos.length);
  photos.push({mediaId:asset.mediaId,label:imageLabel(asset)});
 };
 const visit=(node:ContentNode)=>{
  if(node.type==='bloomImage'&&node.attrs)add(node.attrs);
  if(node.type==='bloomImageGroup'&&Array.isArray(node.attrs?.items))node.attrs.items.slice(0,20).forEach(add);
  node.content?.forEach(visit);
 };
 visit(root);
 return {photos,indexByAsset};
}

/** Each reader mounts a new session when its article revision or access scope changes. */
export function articleImages(request:Request,articleId:string,articleRevision:number,warm?:WarmReaderHandle){
 return createArticleReaderCache(request,articleId,articleRevision,{mark,warm,limit:3});
}
