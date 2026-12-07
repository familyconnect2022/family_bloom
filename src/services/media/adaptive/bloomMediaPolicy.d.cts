export type ImageProfile='content'|'diagram'|'cover'|'thumb'|'moment'|'avatar'|'comment'|'document';
export type CropPosition={x:number;y:number;zoom:number};
export type CropRect={x:number;y:number;w:number;h:number};
export const version:1;
export const profiles:Readonly<Record<ImageProfile,Readonly<{max:number;target:number;q:number;min:number;floor:number}>>>;
export const limits:Readonly<{learningUploadBytes:number;inputBytes:number;inputPixels:number}>;
export function cropRect(width:number,height:number,position?:Partial<CropPosition>,ratio?:number):CropRect;
export const adaptivePolicyVersion: string;
export const videoPolicy: Readonly<{inputBytes:number;maxDuration:number;maxTranscodePixels:number;videoBytes:number;draftBytes:number}>;
