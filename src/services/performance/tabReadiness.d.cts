export type ReadinessState='loading'|'ready'|'cached'|'error'|'static';
export type ReadinessSample={token:number;state:ReadinessState;frameOpportunity:boolean;criticalReady?:boolean};
type Registry={commit:(scope:string,tab:string,state:ReadinessState,criticalReady?:boolean)=>number|null;frame:(scope:string,tab:string,token:number)=>void;clear:(scope:string,tab:string,token:number)=>void;read:(scope:string,tab:string)=>ReadinessSample|null};
export function createTabReadiness():Registry;
export const tabReadiness:Registry;
