import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { getAuth } from '@react-native-firebase/auth';
import { Platform } from 'react-native';
import { isVerifiedDeveloperAccount } from '../../constants/performanceTest';

type CrashRow={id:string;at:string;kind:string;context:string;fatal:boolean;version:string;platform:string;os:string;frames?:string[];reason?:number};
type NativeJournal={setScope(owner:string|null,version:string):void;append(owner:string,row:string):boolean;read(owner:string):string;clear(owner:string):void;supportsExitInfo():boolean};
const native=Platform.OS==='android'?requireOptionalNativeModule<NativeJournal>('BloomCrashJournal'):null;
const version=()=>Constants.expoConfig?.version??'unknown';
const owner=()=>{try{const user=getAuth().currentUser;return isVerifiedDeveloperAccount(user)?user!.uid:null;}catch{return null;}};
const localFile=(uid:string)=>new File(Paths.document,'bloom-crash-'+encodeURIComponent(uid)+'.json');
const rows=(value:string):CrashRow[]=>{try{const parsed=JSON.parse(value);return Array.isArray(parsed)?parsed.filter(r=>r&&typeof r.id==='string'&&typeof r.at==='string').slice(-30):[];}catch{return [];}};
const readLocal=(uid:string)=>{try{const file=localFile(uid);return file.exists?rows(file.textSync()):[];}catch{return [];}};
const writeLocal=(uid:string,row:CrashRow)=>{const file=localFile(uid);const next=[...readLocal(uid),row].slice(-30);if(!file.exists)file.create();file.write(JSON.stringify(next));};
const contexts=new Set(['global_js','article_formula','article_reader','editor_webview','developer_test']);
const kinds=new Set(['Error','TypeError','RangeError','ReferenceError','SyntaxError','URIError','EvalError','AggregateError']);
let screen='other';
const screens=new Set(['/learning-articles','/learning-editor','/learning-library','/settings','/developer-tools','/home','/moments','/family-graph','/login']);
export function setDeveloperCrashScreen(path:string){screen=screens.has(path)?path:'other';}
export function setDeveloperCrashScope(active:boolean){try{native?.setScope(active?owner():null,version());}catch{/* diagnostics never block navigation */}}
// Only static bundle locations are retained. Never serialize a raw error message,
// component props, URLs, TeX, article content, account ID or auth credentials.
export function safeCrashFrames(value:unknown):string[]{
 if(typeof value!=='string')return [];
 return value.slice(0,12000).split('\n').filter(l=>/^\s*at\s/.test(l)).map(l=>l.match(/\b(index\.android\.bundle|index\.bundle):(\d{1,10}):(\d{1,10})\b/)?.[0]??'').filter(Boolean).slice(0,20);
}
export function reportDeveloperCrash(error:unknown,context='global_js',fatal=false):boolean{
 const uid=owner();if(!uid)return false;
 try{
  const e=(error&&typeof error==='object'?error:{}) as {name?:unknown;stack?:unknown};
  const kind=typeof e.name==='string'&&kinds.has(e.name)?e.name:'Error';
  const row:CrashRow={id:'js-'+Date.now()+'-'+Math.random().toString(36).slice(2,8),at:new Date().toISOString(),kind,context:(contexts.has(context)?context:'runtime')+':'+screen,fatal,version:version(),platform:Platform.OS,os:String(Platform.Version),frames:safeCrashFrames(e.stack)};
  if(!native?.append(uid,JSON.stringify(row)))writeLocal(uid,row);
  return true;
 }catch{return false;}
}
export function readDeveloperCrashes():CrashRow[]{
 const uid=owner();if(!uid)return [];
 let remote:CrashRow[]=[];try{remote=rows(native?.read(uid)??'[]');}catch{}
 return [...new Map([...readLocal(uid),...remote].map(row=>[row.id,row])).values()].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,30);
}
export function clearDeveloperCrashes(){const uid=owner();if(!uid)return;native?.clear(uid);const file=localFile(uid);if(file.exists)file.delete();}
export function developerCrashReport(){
 if(!owner())return null;
 let supportsExitInfo=false;try{supportsExitInfo=native?.supportsExitInfo()===true;}catch{}
 return {schemaVersion:1,project:'Family Bloom',exportedAt:new Date().toISOString(),appVersion:version(),platform:Platform.OS,os:String(Platform.Version),nativeExitHistory:supportsExitInfo,records:readDeveloperCrashes()};
}
