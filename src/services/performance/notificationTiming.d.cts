type Phase='total'|'preferences'|'shared'|'personal'|'activity'|'reminders'|'memberDemand'|'memberStart'|'calendar'|'regular'|'yearly'|'history'|'seen'|'queueCaller'|'merge'|'commit'|'commitRequested'|'cacheReuse';
type Outcome='ok'|'failed'|'partial'|'skipped'|'available'|'unknown'|'denied';
export type NotificationLoad={
 begin(phase:Phase):((result?:Outcome)=>void)|undefined;
 point(phase:Phase,result?:Outcome):void;
};
export type NotificationTimingV1={version:1;status:'UNMEASURED'|'PARTIAL'|'MEASURED';dropped:number;
 records:ReadonlyArray<{load:number;phase:Phase;startMs:number|null;elapsedMs:number|null;outcome:Outcome|'pending'}>};
export function createNotificationTiming(clock?:()=>number):{load():NotificationLoad|undefined;finish(discard?:boolean):NotificationTimingV1|undefined};
export function observeRead<T>(handle:NotificationLoad|undefined,phase:Phase,read:()=>Promise<T>):Promise<T>;
