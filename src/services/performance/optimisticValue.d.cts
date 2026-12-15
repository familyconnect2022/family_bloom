export type OptimisticToken<T>={readonly id:number;readonly value:T;readonly version:number};
export type OptimisticSnapshot<T>={base:T;value:T;ready:boolean;pending:OptimisticToken<T>|null};
export function createOptimisticValue<T>(initial:T,equal?:(a:T,b:T)=>boolean):{
 snapshot:()=>OptimisticSnapshot<T>;reset:()=>void;receive:(value:T)=>void;edit:(value:T)=>boolean;
 begin:()=>OptimisticToken<T>|null;ack:(token:OptimisticToken<T>)=>boolean;fail:(token:OptimisticToken<T>)=>boolean;
};
