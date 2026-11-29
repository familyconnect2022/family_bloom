export const readingLayout:Readonly<{lineHeight:number;paragraphAfter:number;headingBefore:number;headingAfter:number;listMargin:number;listIndent:number;formulaMargin:number;headings:readonly number[]}>;
export function paragraphAlignment(value:unknown):'left'|'center'|'right'|'justify';
export function formulaAlignment(display:'block'): 'center';
export function formulaAlignment(display:'inline'): undefined;
export function paragraphRows<T extends {type:string;attrs?:Record<string,any>}>(children:readonly T[]):T[][];
