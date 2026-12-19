export const tabSession:{
 capture(tab:string,owner?:string):object|null;
 mark(handle:object|null,key:'scheduledMs'|'firedMs'|'restoringMs'|'nativeLiveEventMs'):void;
 bind(scope:string|null,platform:string):void;
 start():boolean;stop(reason?:string):void;active():boolean;
 snapshot():string;subscribe(fn:()=>void):()=>void;
 report():{summary:{attempted:number;route:{samples:number;p50Ms:number|null;p95Ms:number|null}}}|null;
 begin(tab:string|null,mode:'manual'|'auto'):unknown;
 event(tab:string,key:'effectMs'|'frameMs',state?:string):void;
 route(tab:string|null):void;snapshotEvent(cached:boolean):void;
 attach(fn:(tab:string)=>boolean):()=>void;select(tab:string):boolean;
 wait(ms:number):Promise<void>;
};
