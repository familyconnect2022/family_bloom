import type {BinaryImage} from '../../media/nativeArticleBinary.cjs';
import type {WarmReaderHandle} from './articleCatalogSession.cjs';
export type ReaderLoad=((assetId:string,retry?:boolean,priority?:0|1)=>Promise<string>)&{focus:(id:string)=>()=>void;
 ahead:{register:(index:number,id:string,run:(ahead:boolean)=>Promise<void>)=>{near:()=>void;stop:()=>void};pause:(value:boolean)=>void};
 watchQueued:(id:string,observe:(notify:(visible:boolean)=>void)=>()=>void)=>()=>void;activate:()=>void;close:()=>void;conversionStats:()=>{calls:number;totalMs:number;maxMs:number;fastCalls:number};stats:()=>{queueTiming:Record<string,number>;entries:number;bytes:number;active:number;queued:number}};
export function dataInfo(value:unknown):{format:string;bytes:number}|null;
export function createArticleReaderCache(request:(body:Record<string,unknown>)=>Promise<{dataUrl?:unknown;imageBytes?:BinaryImage}>,articleId:string,articleRevision:number,options?:{mark?:(metric:'imageCacheReuse'|'imageCacheMiss'|'imageRetry')=>void;warm?:WarmReaderHandle;clock?:()=>number;maxEntries?:number;maxBytes?:number;ttlMs?:number;limit?:number}):ReaderLoad;
