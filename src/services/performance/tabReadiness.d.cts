export type ReadinessState='loading'|'ready'|'cached'|'error'|'static';
export type ReadinessSample={token:number;state:ReadinessState;frameOpportunity:boolean;criticalReady?:boolean};
type Registry={timing:(scope:string,tab:string,token:number)=>{eventAt:number;frameAt:number|null}|null;commit:(scope:string,tab:string,state:ReadinessState,criticalReady?:boolean)=>number|null;frame:(scope:string,tab:string,token:number)=>void;clear:(scope:string,tab:string,token:number)=>void;read:(scope:string,tab:string)=>ReadinessSample|null};
export function createTabReadiness(clock?:()=>number):Registry;
export const tabReadiness:Registry;
