import type {BinaryImage} from '../../media/nativeArticleBinary.cjs';
import type {WarmReaderHandle} from './articleCatalogSession.cjs';
export type ReaderLoad=((assetId:string,retry?:boolean,priority?:0|1)=>Promise<string>)&{activate:()=>void;close:()=>void;conversionStats:()=>{calls:number;totalMs:number;maxMs:number;fastCalls:number};stats:()=>{entries:number;bytes:number;active:number;queued:number}};
export function dataInfo(value:unknown):{format:string;bytes:number}|null;
export function createArticleReaderCache(request:(body:Record<string,unknown>)=>Promise<{dataUrl?:unknown;imageBytes?:BinaryImage}>,articleId:string,articleRevision:number,options?:{mark?:(metric:'imageCacheReuse'|'imageCacheMiss'|'imageRetry')=>void;warm?:WarmReaderHandle;clock?:()=>number;maxEntries?:number;maxBytes?:number;ttlMs?:number;limit?:number}):ReaderLoad;
