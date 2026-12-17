import type {DiagnosticResult} from './readOnlyDiagnostics.cjs';
import type {ReaderLoad} from '../../features/learning/articleReaderCache.cjs';
import type {WarmReaderHandle,createWarmReaderProbe} from '../../features/learning/articleCatalogSession.cjs';
type Request=(body:Record<string,unknown>)=>Promise<any>;
export function runIntelligentReaderBenchmark(options:{onFixture?:(fixture:import('./nativeReaderAudit.cjs').ReaderFixture)=>void;request:Request;validArticle:(a:any)=>boolean;photos:(root:any)=>{mediaId:string}[];makeReader:(request:Request,id:string,revision:number,warm:WarmReaderHandle,limit?:number)=>ReaderLoad;makeProbe:()=>ReturnType<typeof createWarmReaderProbe>;decode:(uri:string)=>Promise<void>;guard:()=>boolean;compareConcurrency?:boolean;reverseOrder?:boolean;progress?:(step:string)=>void;clock?:()=>number}):Promise<DiagnosticResult>;
