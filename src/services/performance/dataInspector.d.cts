export type Metric='apiAttempt'|'apiResponse'|'apiTransportError'|'apiCompleted'|'apiFailed'|'apiRetry'|'imageCacheReuse'|'imageCacheMiss'|'imageRetry'|'listenerAcquire'|'listenerRelease'|'listenerStart'|'listenerStop';
export type InspectorSummary={runId:string;platform:'web'|'android';scenarioId:string;running:boolean;durationMs:number;counts:Partial<Record<Metric,number>>;droppedEvents:number};
export const scenarios:readonly string[];
export function start(platform:'web'|'android',scenario:string):boolean;
export function stop():void;
export function discard():void;
export function mark(metric:Metric):void;
export function span(startMetric:Metric|null,okMetric:Metric,errorMetric:Metric):((ok:boolean)=>void)|undefined;
export function summary():InspectorSummary|null;
export function report():(InspectorSummary&{schemaVersion:2;coverage:string;clock:string;events:unknown[];unmeasured:string[];serverCoverage?:{status:'UNMEASURED'|'PARTIAL'|'MEASURED';completedMediaEvents:number;measuredMediaEvents:number;droppedEvents:number;readCounterKind:string;phaseSemantics:string};articleServerCoverage?:{status:'UNMEASURED'|'PARTIAL'|'MEASURED';completedArticleEvents:number;measuredArticleEvents:number;droppedEvents:number;readCounterKind:string;phaseSemantics:string}})|null;

export const guidedCases: readonly Readonly<{id:string;title:string;hint:string}>[];
export function beginApiAttempt(action:unknown,route:'web'|'gateway'): {response(status:number):void;serverTiming(raw:unknown):void;mediaTransport(format:'binary'|'json',authMs:number,bodyMs:number,conversionMs?:number,bodyBytes?:number):void;retry(reason:'auth-refresh'|'upload-route-fallback'):void;finish(ok:boolean,code?:unknown,aborted?:boolean,phase?:string):void}|undefined;
