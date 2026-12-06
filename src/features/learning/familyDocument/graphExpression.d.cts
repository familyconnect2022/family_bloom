import type {GraphValue} from './graphCore.cjs';
import {compile,plot,survey} from './graphCore.cjs';
type Compiled=ReturnType<typeof compile>;
type Parameter='a'|'b'|'c';
export function parseGraphExpression(source:string):
 {ok:true;expression:string;parameters:Parameter[];compiled:Compiled}|{ok:false;message:string};
export function evaluateGraphNumber(source:string):number|null;
export function graphHasData(compiled:Compiled,params:GraphValue['params']):boolean;
export function omitExcludedSegments(graph:GraphValue,curves:ReturnType<typeof plot>,analysis:ReturnType<typeof survey>):ReturnType<typeof plot>;

export function graphExpressionTex(expression:string):string;
