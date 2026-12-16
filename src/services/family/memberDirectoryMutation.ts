import { getAuth } from "@react-native-firebase/auth";
import { familyHomeWarmCache } from "../bootstrap/familyHomeWarmCache";
import { setSharedRealtimeSuspendedWhere } from "../realtime/sharedRealtimeRegistry";

// Member list display only; permission reads/Firestore transaction paths are unchanged.
export function withMemberDirectoryMutation<T>(uid:string,familyIds:readonly string[],work:()=>Promise<T>):Promise<T>{
  if(getAuth().currentUser?.uid!==uid)return Promise.reject(Error("MEMBER_SCOPE_CHANGED"));
  return familyHomeWarmCache.withMemberMutation(uid,familyIds,()=>{
    if(getAuth().currentUser?.uid!==uid)throw Error("MEMBER_SCOPE_CHANGED");
    return work();
  },(familyId,suspended)=>{
    setSharedRealtimeSuspendedWhere(key=>{
      const prefix="family.members:";
      if(!key.startsWith(prefix))return false;
      try{const scope=JSON.parse(key.slice(prefix.length));return Array.isArray(scope)&&scope[0]===uid&&scope[1]===familyId;}
      catch{return false;}
    },suspended);
  });
}
