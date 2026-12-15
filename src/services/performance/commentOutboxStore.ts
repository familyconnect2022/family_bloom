import AsyncStorage from '@react-native-async-storage/async-storage';
import type {CommentOutboxStore} from './commentOutbox.cjs';
// One process-local serial owner per key; AsyncStorage persists intent records.
const queue=new Map<string,Promise<unknown>>();
function serial<T>(key:string,work:()=>Promise<T>):Promise<T>{
 const next=(queue.get(key)??Promise.resolve()).catch(()=>{}).then(work);
 queue.set(key,next);void next.then(()=>release(),()=>release());
 function release(){if(queue.get(key)===next)queue.delete(key);}
 return next;
}
async function read(key:string):Promise<unknown|null>{
 const raw=await AsyncStorage.getItem(key);if(raw===null)return null;
 if(raw.length>600000)throw Error('OUTBOX_INVALID');
 return JSON.parse(raw);
}
export const commentOutboxStore:CommentOutboxStore={
 read:key=>serial(key,()=>read(key)),
 update:(key,change)=>serial(key,async()=>{
  const old=await read(key),next=change(old);if(next===old)return;
  if(next===null)await AsyncStorage.removeItem(key);else await AsyncStorage.setItem(key,JSON.stringify(next));
 }),
};
