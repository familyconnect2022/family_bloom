export const DISPLAY_TTL_MS:number;
export function createPersonReadScope(options?:{clock?:()=>number;scopeError?:string;dataError?:string}):{
 setScope:(uid:string|null|undefined,fid:string|null|undefined,stamp:string|null|undefined)=>void;
 read:<T>(uid:string|null|undefined,fid:string,kind:string,work:()=>Promise<T>,options?:{reuse?:boolean;forceServer?:boolean;cacheable?:(value:T)=>boolean})=>Promise<T>;
 invalidate:(fid:string)=>void;
 withMutation:<T>(fid:string,work:()=>Promise<T>)=>Promise<T>;
};
export const personReadScope:ReturnType<typeof createPersonReadScope>;
