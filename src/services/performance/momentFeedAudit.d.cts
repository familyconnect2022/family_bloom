import type {DiagnosticResult} from './readOnlyDiagnostics.cjs';
export function runMomentFeedAudit(options:{read:()=>Promise<unknown>;guard:()=>boolean;progress:(step:string)=>void}):Promise<DiagnosticResult>;
