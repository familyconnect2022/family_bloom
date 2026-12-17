import type {DiagnosticResult} from './readOnlyDiagnostics.cjs';
export function runOfflinePilot(guard:()=>boolean):Promise<DiagnosticResult>;
