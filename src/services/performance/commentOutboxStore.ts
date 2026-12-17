import AsyncStorage from '@react-native-async-storage/async-storage';
import type {CommentOutboxStore} from './commentOutbox.cjs';
// One process-local serial owner per key; AsyncStorage persists intent records.
import {createKeyedSerial} from './keyedSerial.cjs';
const serial=createKeyedSerial();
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
