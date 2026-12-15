export function createPersonReadScope():{setScope:(uid:string|null|undefined,fid:string|null|undefined,stamp:string|null|undefined)=>void;read:<T>(uid:string|null|undefined,fid:string,kind:string,work:()=>Promise<T>)=>Promise<T>};
export const personReadScope:ReturnType<typeof createPersonReadScope>;
