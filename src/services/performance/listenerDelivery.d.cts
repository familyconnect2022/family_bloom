export function notifyData<T>(onData:(value:T)=>void,onError:((error:any)=>void)|undefined,value:T):void;
export function notifyError(onError:((error:any)=>void)|undefined,error:unknown):void;
export function stopListener(stop:(()=>void)|null|undefined):void;
