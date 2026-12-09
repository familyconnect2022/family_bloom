import {mark} from '../../services/performance/dataInspector.cjs';
type ContentNode={type:string;attrs?:Record<string,any>;content?:ContentNode[]};
type Request=(body:Record<string,unknown>)=>Promise<{dataUrl?:unknown}>;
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
export function articleImages(request:Request,articleId:string,articleRevision:number){
 const images=new Map<string,Promise<string>>();
 return (assetId:string,retry=false)=>{
  if(!validId(assetId))return Promise.reject(Error('INVALID_IMAGE'));
  if(retry){mark('imageRetry');images.delete(assetId);}
  const cached=images.get(assetId);
  if(cached){mark('imageCacheReuse');return cached;}
  mark('imageCacheMiss');
  const media=Promise.resolve().then(async()=>{
   const {dataUrl}=await request({action:'readArticleMedia',articleId,expectedArticleRevision:articleRevision,assetId});
   if(typeof dataUrl!=='string'||dataUrl.length>2800000||!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl))throw Error('INVALID_IMAGE');
   return dataUrl;
  });
  images.set(assetId,media);
  void media.catch(()=>{if(images.get(assetId)===media)images.delete(assetId);});
  return media;
 };
}
