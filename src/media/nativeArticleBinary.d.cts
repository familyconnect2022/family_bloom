export type BinaryImage={format:string;data:Uint8Array};
export function dataInfo(value:unknown):{format:string;bytes:number}|null;
export function validBinary(value:unknown):value is BinaryImage;
export function fromDataUrl(value:unknown):BinaryImage|null;
export function toDataUrl(value:BinaryImage):string;
export function responseImage(value:unknown):BinaryImage|null;
export function readNativeBinaryImage(response:{headers:{get(name:string):string|null};body?:{getReader():{read():Promise<{done:boolean;value?:Uint8Array}>;cancel():Promise<unknown>}}|null}):Promise<BinaryImage>;
