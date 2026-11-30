export type LogoutAction='check'|'sync';
export type LogoutResult={ok:boolean;pending:number;failed:number};
export type LogoutChoice='sync'|'leave'|'cancel';
export type LogoutPhase='check-error'|'confirm'|'sync-error';
export function decodeLogoutResult(value:unknown,action:LogoutAction):LogoutResult;
export function allowLogoutRequest(action:LogoutAction,body:unknown):boolean;
export function prepareDraftLogout(options:{families:string[];run:(familyId:string,action:LogoutAction)=>Promise<LogoutResult>;ask:(phase:LogoutPhase,pending:number)=>Promise<LogoutChoice>;active:()=>boolean}):Promise<boolean>;
