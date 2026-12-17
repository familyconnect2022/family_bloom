type Queue={read<T>(parts:readonly unknown[],work:()=>Promise<T>,priority?:number):Promise<T>;reset():void;pump():void};
export const displayQueue:Queue;
export function createDisplayQueue(budget?:()=>number,clock?:()=>number):Queue;
