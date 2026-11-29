export function clamp(x:unknown,min:number,max:number,fallback:number):number;
export function resolvedLayout(layout:unknown,n:number):string;
export type Placement={col:number;span:number;row:number;rows:number};
export function layoutPlan(n:number,layout:unknown):Placement[];
export function imageGeometry(asset:Record<string,any>,frameWidth:number,naturalRatio:number,groupHeight?:number,groupFit?:'contain'|'cover'):{width:number;height:number;rotation:number;rw:number;rh:number;ww:number;wh:number;iw:number;ih:number;ix:number;iy:number};
export function gridGeometry(plan:Placement[],width:number,gap:number,baseHeight:number,measured:Record<number,number>):{height:number;tiles:{left:number;top:number;width:number;frameHeight:number}[]};
