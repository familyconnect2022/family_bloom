import type {BinaryImage,readNativeBinaryImage} from './nativeArticleBinary.cjs';
export function readArticleBatch(
 response:Parameters<typeof readNativeBinaryImage>[0],
 ids:unknown,
 clock?:()=>number
):Promise<{
 value:{ok:true;images:Array<{assetId:string;imageBytes:BinaryImage}>};
 bodyMs:number;
 conversionMs:number;
 size:number;
}>;
