type Route={id:string;path:string;href:string};
type Snapshot={running:boolean;completed:number;total:number;step:{cycle:number;tab:string}|null;report:unknown|null};
type Context={scope:string|null;platform:'web'|'android';path:string;origin:Route;routes:readonly Route[];foreground:()=>boolean;navigate:(href:string)=>void;startTrace:()=>string|null;finishTrace:(id:string,discard:boolean)=>unknown};
export type AutoTestController={configure:(context:Context|null)=>void;disconnect:()=>void;snapshot:()=>Snapshot;subscribe:(listener:()=>void)=>()=>void;start:(input?:{benchmarkStages?:unknown[];benchmarkInspector?:unknown})=>boolean;cancel:()=>void};
export function createAutoTestController(options?:{clock?:()=>number;sleep?:(ms:number)=>Promise<void>;timeoutMs?:number;settleMs?:number}):AutoTestController;
export const autoTestController:AutoTestController;
