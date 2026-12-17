type Route={id:string;path:string;href:string};
export const auditRoutes:readonly Route[];
type Snapshot={running:boolean;completed:number;total:number;step:{cycle:number;tab:string}|null;report:unknown|null};
type Context={extended?:boolean;scope:string|null;platform:'web'|'android';path:string;origin:Route;routes:readonly Route[];foreground:()=>boolean;evidence?:string;navigate:(href:string,guard:()=>boolean,pathSeen:()=>void)=>void|Promise<void>;readPending?:()=>number|null;readListenerSnapshot?:()=>{active:number;subscribers:number;idle:number;suspended:number};startTrace:()=>string|null;finishTrace:(id:string,discard:boolean)=>unknown};
export type AutoTestController={commitScreen:(sample:string,tab:string)=>void;beginImage:()=>((ok:boolean|null)=>void)|undefined;sampleId:()=>string|null;configure:(context:Context|null)=>void;disconnect:()=>void;snapshot:()=>Snapshot;subscribe:(listener:()=>void)=>()=>void;start:(input?:{suiteStartedAt?:string;fixture?:import('./nativeReaderAudit.cjs').ReaderFixture;benchmarkStages?:unknown[];benchmarkInspector?:unknown})=>boolean;cancel:()=>void};
export function createAutoTestController(options?:{clock?:()=>number;sleep?:(ms:number)=>Promise<void>;timeoutMs?:number;settleMs?:number}):AutoTestController;
export const autoTestController:AutoTestController;
export type NativeDock={snapshot:()=>{focused:boolean;tab:string|null;live:boolean};press:(tab:string)=>{prevented:boolean;navigated:boolean}|undefined};
export function navigateNativeTab(options:{pathSeen?:()=>void;target:Route;origin:Route;routes:readonly Route[];readRoute:()=>{path:string;inTabs:boolean};readDock:()=>NativeDock|null;openRoute:(href:string)=>void;guard:()=>boolean;clock?:()=>number;sleep?:(ms:number)=>Promise<void>;timeoutMs?:number}):Promise<void>;
