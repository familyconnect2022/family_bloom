import {tabSession} from './tabSession.cjs';
import {useEffect,useLayoutEffect,useRef} from 'react';
import {AppState} from 'react-native';
import {useNavigationContainerRef,usePathname,useRouter,useSegments} from 'expo-router';
import {useAuth} from '../../context/AuthContext';
import {isVerifiedDeveloperAccount} from '../../constants/performanceTest';
import {readListenerSnapshot} from '../realtime/sharedRealtimeRegistry';
import {start,stop,discard,summary,report} from './dataInspector.cjs';
import {auditRoutes,autoTestController,navigateNativeTab,type NativeDock} from './autoTestController.cjs';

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
let nativeDock:NativeDock|null=null;
// Mounted by the same dock host that processes real gestures. Identity-checked
// cleanup prevents an old host from clearing its replacement.
export function registerNativeAutoTestDock(dock:NativeDock){
 nativeDock=dock;
 return ()=>{if(nativeDock===dock)nativeDock=null;};
}
export function AutoTestRoot({enabled}:{enabled:boolean}){
 const {user,activeFamilyId,learningSessionEpoch,authStatus,profileStatus,membershipStatus,singleSessionStatus}=useAuth();
 const navigation=useNavigationContainerRef();
 const path=usePathname(),router=useRouter(),segments=useSegments();
 const inTabs=segments[0]==='(tabs)';
 const current=useRef({path,inTabs});
 const scope=enabled&&authStatus==='signed-in'&&profileStatus==='ready'&&membershipStatus==='ready'&&(singleSessionStatus==='active'||singleSessionStatus==='off')&&isVerifiedDeveloperAccount(user)&&user?.uid&&activeFamilyId&&learningSessionEpoch?JSON.stringify([user.uid,activeFamilyId,learningSessionEpoch]):null;
 useLayoutEffect(()=>{
  current.current={path,inTabs};
  tabSession.bind(scope,'android');
  tabSession.route(routes.find(r=>r.path===path)?.id??null);
  autoTestController.configure({extended:true,scope,platform:'android',path,origin,routes,evidence:'native-focused-committed-tab-and-live-lifecycle',foreground:()=>AppState.currentState==='active',
   readStackDepth:()=>navigation.current?.getRootState()?.routes.length??null,
   navigate:async(href,guard,pathSeen)=>{
    if(auditRoutes.some(r=>r.href===href)){if(guard())router.navigate(href as never);return;}
    if(href===origin.href){if(guard())router.dismissTo(origin.href as never);return;}
    const target=routes.find(r=>r.href===href);
    if(!target)throw Error('UNEXPECTED_ROUTE');
    await navigateNativeTab({pathSeen,target,origin,routes,readRoute:()=>current.current,readDock:()=>nativeDock,openRoute:value=>router.push(value as never),guard});
   },
   readListenerSnapshot:()=>readListenerSnapshot(true),
   readPending:()=>{const c=summary()?.counts;return c?(c.apiAttempt??0)-(c.apiCompleted??0)-(c.apiFailed??0):null;},
   startTrace:()=>start('android','G1-T02')?summary()?.runId??null:null,
   finishTrace:(id,drop)=>{if(summary()?.runId!==id)return null;if(drop){discard();return null;}stop();return report();}
  });
 },[scope,path,navigation,router,inTabs]);
 useEffect(()=>{
  const subscription=AppState.addEventListener('change',state=>{if(state!=='active'){tabSession.stop('BACKGROUND');autoTestController.stopSeries();autoTestController.cancel();}});
  return ()=>{subscription.remove();tabSession.bind(null,"android");autoTestController.disconnect();};
 },[]);
 return null;
}
