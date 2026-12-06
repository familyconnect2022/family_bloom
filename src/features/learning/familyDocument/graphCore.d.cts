export type GraphValue={schemaVersion:1;expressions:{expression:string;color:string;strokeWidth?:number}[];xRange:[number,number];yRange:[number,number];width:number;ratio:number;align:'left'|'center'|'right';radius:number;border:number;caption:string;flags:string[];params:Record<string,number>;tangentX:number;labelSize?:number};
export function validGraph(v:unknown):v is GraphValue;
export function defaultGraph():GraphValue;
export function compile(s:string):{mode:'explicit'|'implicit';eval:(x:number,y?:number,p?:Record<string,number>)=>number};
export function plot(g:GraphValue):{color:string;path:string}[];
export function survey(g:GraphValue):{index:number;implicit?:boolean;points:{kind:string;x:number;y:number}[];intervals:{from:number;to:number;trend:string}[];tangent?:{x:number;y:number;slope:number}|null;algebra?:{excluded:number[];complete:boolean;asymptotes:{kind:string;x?:number;slope?:number;intercept?:number}[];symmetry:{kind:string;x:number;y?:number}[];limits:string[]}|null;derivatives?:{x:number;first:number;second:number}|null;note:string}[];
export const palette:string[];export const flags:string[];
