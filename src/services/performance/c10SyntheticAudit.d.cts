import type {DiagnosticResult} from './readOnlyDiagnostics.cjs';
export function runC10SyntheticAudit(options:{guard:()=>boolean;clock?:()=>number}):Promise<DiagnosticResult>;
