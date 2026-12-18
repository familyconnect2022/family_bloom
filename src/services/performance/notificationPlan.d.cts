export function reminderPlan(prefs:{birthdays:boolean;memorials:boolean;events:boolean;onThisDay:boolean}, discovery:boolean):{calendar:boolean;history:boolean};
export function memberForLoad<T>(familyId:string,uid:string,read:(familyId:string,uid:string)=>Promise<T>):(familyId:string,uid:string)=>Promise<T>;
