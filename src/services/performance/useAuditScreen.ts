import {useCallback,useSyncExternalStore} from 'react';
import {useFocusEffect} from 'expo-router';
import {autoTestController} from './autoTestController.cjs';
import {tabReadiness,type ReadinessState} from './tabReadiness.cjs';

export function useAuditScreen(tab:'learning'|'garden'|'notifications',state:ReadinessState,enabled=true){
 const sample=useSyncExternalStore(autoTestController.subscribe,autoTestController.sampleId);
 useFocusEffect(()=>{if(enabled&&sample)autoTestController.commitScreen(sample,tab);});
 useFocusEffect(useCallback(()=>{
  if(!enabled||!sample||autoTestController.snapshot().step?.tab!==tab)return;
  const token=tabReadiness.commit(sample,tab,state);
  if(token===null)return;
  const frame=requestAnimationFrame(()=>tabReadiness.frame(sample,tab,token));
  return ()=>{cancelAnimationFrame(frame);tabReadiness.clear(sample,tab,token);};
 },[enabled,sample,tab,state]));
}
