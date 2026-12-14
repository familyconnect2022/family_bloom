import {useEffect,useLayoutEffect} from 'react';
import {AppState} from 'react-native';
import {usePathname,useRouter,useSegments} from 'expo-router';
import {useAuth} from '../../context/AuthContext';
import {isVerifiedDeveloperAccount} from '../../constants/performanceTest';
import {start,stop,discard,summary,report} from './dataInspector.cjs';
import {autoTestController} from './autoTestController.cjs';

const origin={id:'inspector',path:'/developer-tools',href:'/(internal)/developer-tools'};
// Start with an explicit non-index route so entering an already mounted tab
// navigator never depends on its last selected/default tab.
const routes=[
 {id:'moments',path:'/moments',href:'/(tabs)/moments'},
 {id:'planner',path:'/planner',href:'/(tabs)/planner'},
 {id:'family',path:'/family',href:'/(tabs)/family'},
 {id:'play',path:'/play',href:'/(tabs)/play'},
 {id:'home',path:'/',href:'/(tabs)'},
];
const dockOrder=['home','moments','planner','family','play'];
let dockPress:((index:number)=>void)|null=null;
// Mounted by the same dock host that processes real gestures. Identity-checked
// cleanup prevents an old host from clearing its replacement.
export function registerNativeAutoTestDock(press:(index:number)=>void){
 dockPress=press;
 return ()=>{if(dockPress===press)dockPress=null;};
}
export function AutoTestRoot({enabled}:{enabled:boolean}){
 const {user,activeFamilyId,learningSessionEpoch,authStatus,profileStatus,membershipStatus,singleSessionStatus}=useAuth();
 const path=usePathname(),router=useRouter(),segments=useSegments();
 const inTabs=segments[0]==='(tabs)';
 const scope=enabled&&authStatus==='signed-in'&&profileStatus==='ready'&&membershipStatus==='ready'&&(singleSessionStatus==='active'||singleSessionStatus==='off')&&isVerifiedDeveloperAccount(user)&&user?.uid&&activeFamilyId&&learningSessionEpoch?JSON.stringify([user.uid,activeFamilyId,learningSessionEpoch]):null;
 useLayoutEffect(()=>{
  autoTestController.configure({scope,platform:'android',path,origin,routes,foreground:()=>AppState.currentState==='active',
   navigate:href=>{
    if(href===origin.href||path===origin.path){router.navigate(href as never);return;}
    const target=routes.find(r=>r.href===href);
    if(!inTabs||!target||!dockPress)throw Error('NATIVE_DOCK_NOT_READY');
    dockPress(dockOrder.indexOf(target.id));
   },
   startTrace:()=>start('android','G1-T02')?summary()?.runId??null:null,
   finishTrace:(id,drop)=>{if(summary()?.runId!==id)return null;if(drop){discard();return null;}stop();return report();}
  });
 },[scope,path,router,inTabs]);
 useEffect(()=>{
  const subscription=AppState.addEventListener('change',state=>{if(state!=='active')autoTestController.cancel();});
  return ()=>{subscription.remove();autoTestController.disconnect();};
 },[]);
 return null;
}
