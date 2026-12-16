import { useEffect, useMemo, useRef, useState } from "react";
import { useFamilyMembersRealtime } from "../../context/FamilyRealtimeContext";
import { useAuth } from "../../context/AuthContext";
import { useOptionalTabLiveEffect, type MainTabId } from "../../context/TabRuntimeContext";
import { familyService } from "../../services/family/familyService";
import { familyHomeWarmCache } from "../../services/bootstrap/familyHomeWarmCache";
import { subscribeSharedRealtime } from "../../services/realtime/sharedRealtimeRegistry";
import {isAuthorizationError} from "../../services/performance/cachePolicy.cjs";
import {getAuth} from '@react-native-firebase/auth';
import type { FamilyMember } from "../../types";

type Options = { runtimeTabId?: MainTabId };
const EMPTY_MEMBERS:FamilyMember[]=[];

const sortMembers = (items: FamilyMember[]) => [...items].sort((a, b) => a.displayName.localeCompare(b.displayName, "vi"));
// Only the physical owner normalizes and persists a server-confirmed snapshot.
const watchMemberOwner=(uid:string,familyId:string,onData:(members:FamilyMember[])=>void,onError:(error:unknown)=>void,isCurrent:()=>boolean)=>{
 const live=()=>isCurrent()&&getAuth().currentUser?.uid===uid;
 return familyService.watchMembers(familyId,items=>{
  if(!live())return;
  const sorted=sortMembers(items);familyHomeWarmCache.update(uid,familyId,{members:sorted});onData(sorted);
 },error=>{if(!live())return;if(isAuthorizationError(error))familyHomeWarmCache.invalidateMembers(uid,familyId);onError(error);},{confirmedOnly:true});
};

/**
 * Cache-first member hook.
 *
 * Main-tab callers pass runtimeTabId so the physical Firestore listener exists
 * only while that surface is ACTIVE. Transient routes omit runtimeTabId and own
 * a normal mount-scoped listener. The legacy root provider is cache-only.
 */
export const useFamilyMembers = (familyId: string | null | undefined, options: Options = {}) => {
  const { user, learningSessionEpoch, profileStatus, membershipStatus, singleSessionStatus, families } = useAuth();
  const shared = useFamilyMembersRealtime();
  const verified=profileStatus==="ready"&&membershipStatus==="ready"&&(singleSessionStatus==="active"||singleSessionStatus==="off");
  const memberRole=families.find(item=>item.familyId===familyId)?.role;
  const scopeKey=verified&&user?.uid&&familyId&&learningSessionEpoch&&memberRole?JSON.stringify([user.uid,familyId,learningSessionEpoch,memberRole]):null;
  const sharedMatches = !!scopeKey && shared?.scopeKey === scopeKey && shared?.familyId === familyId;
  const [members, setMembers] = useState<FamilyMember[]>(() => sharedMatches ? shared?.members ?? [] : []);
  const [loading, setLoading] = useState(!!familyId && !(sharedMatches && shared?.members.length));
  const [error, setError] = useState<unknown>(null);
  const runtimeTabId = options.runtimeTabId;
  const activeFamilyRef = useRef<string | null | undefined>(familyId);
  const activeUserUidRef = useRef(user?.uid);
  const scopeRef=useRef(scopeKey);
  scopeRef.current=scopeKey;
  const [displayScope,setDisplayScope]=useState(scopeKey);
  const liveScopeRef=useRef<string|null>(null);
  if(liveScopeRef.current!==scopeKey)liveScopeRef.current=null;
  activeFamilyRef.current = familyId;
  activeUserUidRef.current = user?.uid;

  useEffect(() => {
    if(scopeKey&&liveScopeRef.current===scopeKey)return;
    const cached = sharedMatches ? shared?.members ?? [] : [];
    setDisplayScope(scopeKey);
    setMembers(cached);
    setError(sharedMatches ? shared?.error ?? null : null);
    setLoading(!!familyId && cached.length === 0);
  }, [familyId, scopeKey, shared?.error, shared?.members, sharedMatches]);

  // All mounted consumers (including retained inactive tabs) observe the same
  // local owner. A fresh confirmed snapshot or denial must reach them without
  // opening a second Firestore subscription. Scope changes fence callbacks.
  useEffect(()=>{
    if(!scopeKey||!user?.uid||!familyId)return;
    const uid=user.uid;
    return familyHomeWarmCache.subscribeMembers(uid,familyId,(items,invalidated)=>{
      if(scopeRef.current!==scopeKey||activeUserUidRef.current!==uid||activeFamilyRef.current!==familyId)return;
      liveScopeRef.current=scopeKey;
      setDisplayScope(scopeKey);
      setMembers(items);
      setLoading(!!invalidated&&familyHomeWarmCache.isMemberMutationActive(uid,familyId));
    });
  },[scopeKey,user?.uid,familyId]);

  // Transient/detail routes own a listener only for their mounted lifetime.
  useEffect(() => {
    if (!familyId || runtimeTabId || !scopeKey) return;
    setLoading((current) => current || members.length === 0);
    return subscribeSharedRealtime<FamilyMember[]>({
      key:`family.members:${scopeKey}`,listenerName:"family.members",
      suspended:familyHomeWarmCache.isMemberMutationActive(user!.uid,familyId),
      start:(onData,onError,isCurrent)=>watchMemberOwner(user!.uid,familyId,onData,onError,isCurrent),
      onData:(items) => {
        const requestUid = user?.uid;
        if (scopeRef.current !== scopeKey || activeFamilyRef.current !== familyId || activeUserUidRef.current !== requestUid) return;
        liveScopeRef.current=scopeKey;
        setDisplayScope(scopeKey);
        setMembers(items);
        setError(null);
        setLoading(false);
      },
      onError:(nextError) => {
        if (scopeRef.current !== scopeKey || activeFamilyRef.current !== familyId || activeUserUidRef.current !== user?.uid) return;
        if(isAuthorizationError(nextError)){liveScopeRef.current=scopeKey;setDisplayScope(scopeKey);setMembers([]);}
        setError(nextError);
        setLoading(false);
      },
    });
  }, [familyId, runtimeTabId, user?.uid, scopeKey]); // members intentionally excluded: it is only an initial-loading hint.

  // Main tabs do not stay live while hidden. The ACTIVE tab owns the listener.
  useOptionalTabLiveEffect(runtimeTabId, (scope) => {
    if (!runtimeTabId || !familyId || !scopeKey) return;
    setLoading((current) => current || members.length === 0);
    return subscribeSharedRealtime<FamilyMember[]>({
      key:`family.members:${scopeKey}`,listenerName:"family.members",
      suspended:familyHomeWarmCache.isMemberMutationActive(user!.uid,familyId),
      start:(onData,onError,isCurrent)=>watchMemberOwner(user!.uid,familyId,onData,onError,isCurrent),
      onData:(items) => {
        const requestUid = user?.uid;
        if (!scope.isCurrent() || scopeRef.current !== scopeKey || activeFamilyRef.current !== familyId || activeUserUidRef.current !== requestUid) return;
        liveScopeRef.current=scopeKey;
        setDisplayScope(scopeKey);
        setMembers(items);
        setError(null);
        setLoading(false);
      },
      onError:(nextError) => {
        if (!scope.isCurrent() || scopeRef.current !== scopeKey || activeFamilyRef.current !== familyId || activeUserUidRef.current !== user?.uid) return;
        if(isAuthorizationError(nextError)){liveScopeRef.current=scopeKey;setDisplayScope(scopeKey);setMembers([]);}
        setError(nextError);
        setLoading(false);
      },
    });
  }, [familyId, runtimeTabId, user?.uid, scopeKey]);

  const visibleMembers=useMemo(()=>scopeKey&&displayScope===scopeKey?members:EMPTY_MEMBERS,[scopeKey,displayScope,members]);
  const memberByUid = useMemo(
    () => new Map(visibleMembers.map((member) => [member.uid, member])),
    [visibleMembers],
  );

  return { members:visibleMembers, memberByUid, loading:!!scopeKey&&(displayScope!==scopeKey||loading), error:scopeKey&&displayScope===scopeKey?error:null };
};
