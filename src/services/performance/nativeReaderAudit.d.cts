export type ReaderFixture={articleId:string;articleRevision:number};
export type ReaderProbe={queueTiming?:()=>Record<string,number>;decoded:Set<object>;pictures:number;height:number;content:number;scroll:null|((y:number)=>void);failed:boolean};
export function registerGarden(sample:string,adapter:{open:(fixture:ReaderFixture,probe:ReaderProbe,valid:()=>boolean)=>Promise<void>;close:(probe:ReaderProbe)=>void}):()=>void;
