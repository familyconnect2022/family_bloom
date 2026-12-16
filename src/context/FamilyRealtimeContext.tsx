import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { familyHomeWarmCache } from "../services/bootstrap/familyHomeWarmCache";
import type { EventPage, FamilyEvent, FamilyMember, MomentPage } from "../types";
import { useAuth } from "./AuthContext";

type FamilyMembersRealtimeValue = {
  scopeKey:string|null;
  familyId: string | null;
  members: FamilyMember[];
  memberByUid: Map<string, FamilyMember>;
  loading: boolean;
  error: unknown;
  retryRealtime: () => void;
};

type FamilyMomentsRealtimeValue = {
  familyId: string | null;
  page: MomentPage;
  loading: boolean;
  error: unknown;
  retryRealtime: () => void;
};

type FamilyEventsRealtimeValue = {
  familyId: string | null;
  upcomingPage: EventPage;
  upcomingLoading: boolean;
  upcomingError: unknown;
  yearlyEvents: FamilyEvent[];
  yearlyLoading: boolean;
  yearlyError: unknown;
  retryRealtime: () => void;
};

const EMPTY_MOMENT_PAGE: MomentPage = { items: [], cursor: null, hasMore: false };
const EMPTY_EVENT_PAGE: EventPage = { items: [], cursor: null, hasMore: false };

const FamilyMembersRealtimeContext = createContext<FamilyMembersRealtimeValue | null>(null);
const FamilyMomentsRealtimeContext = createContext<FamilyMomentsRealtimeValue | null>(null);
const FamilyEventsRealtimeContext = createContext<FamilyEventsRealtimeValue | null>(null);

/**
 * P2 cache bridge for the active family.
 *
 * IMPORTANT: despite the legacy public name, this provider no longer owns any
 * Firestore feature listener. It only hydrates the uid/family-scoped warm cache
 * so Home and a newly-focused feature can paint familiar content immediately.
 *
 * Live ownership now belongs to the feature hook/surface that is ACTIVE. This
 * removes the old root fan-out where members, Moments, upcoming Events and
 * yearly Events all stayed live simply because the app root was mounted.
 * Keeping the narrow contexts during migration preserves existing call sites
 * without re-introducing root listener ownership.
 */
export const FamilyRealtimeProvider = ({ children }: { children: React.ReactNode; liveReady?: boolean }) => {
  const { user, userProfile, families, profileStatus,membershipStatus,singleSessionStatus,learningSessionEpoch } = useAuth();
  const requestedFamilyId = userProfile?.activeFamilyId ?? null;
  const verified=profileStatus==="ready"&&membershipStatus==="ready"&&(singleSessionStatus==="active"||singleSessionStatus==="off");
  const role=families.find(item=>item.familyId===requestedFamilyId)?.role;
  const familyId = verified&&requestedFamilyId&&role ? requestedFamilyId : null;
  const scopeKey=familyId&&user?.uid&&learningSessionEpoch?JSON.stringify([user.uid,familyId,learningSessionEpoch,role]):null;
  const [hydratedScope,setHydratedScope]=useState<string|null>(null);

  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [momentsPage, setMomentsPage] = useState<MomentPage>(EMPTY_MOMENT_PAGE);
  const [upcomingPage, setUpcomingPage] = useState<EventPage>(EMPTY_EVENT_PAGE);
  const [yearlyEvents, setYearlyEvents] = useState<FamilyEvent[]>([]);
  const [loading, setLoading] = useState(!!familyId);
  const [error, setError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const reloadCache = useCallback(() => setReloadKey((value) => value + 1), []);

  useEffect(() => {
    setHydratedScope(null);
    setMembers([]);
    setMomentsPage(EMPTY_MOMENT_PAGE);
    setUpcomingPage(EMPTY_EVENT_PAGE);
    setYearlyEvents([]);
    setLoading(!!familyId);
    setError(null);

    if (!user?.uid || !familyId || !scopeKey) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    let liveMembers=false;
    const stopMembers=familyHomeWarmCache.subscribeMembers(user.uid,familyId,items=>{if(!cancelled){liveMembers=true;setMembers(items);}});
    const apply = (cached: Awaited<ReturnType<typeof familyHomeWarmCache.read>> | null) => {
      if (cancelled) return;
      setHydratedScope(scopeKey);
      if (cached) {
        if(!liveMembers)setMembers(cached.members);
        setUpcomingPage({ items: cached.upcomingEvents, cursor: null, hasMore: cached.upcomingHasMore });
        setYearlyEvents(cached.yearlyEvents);
        setMomentsPage({ items: cached.moments, cursor: null, hasMore: cached.momentsHaveMore });
      }
      setLoading(false);
    };

    const memory = familyHomeWarmCache.peek(user.uid, familyId);
    if (memory) {
      apply(memory);
      if(memory.diskHydrated)return () => { cancelled = true; stopMembers(); };
    }

    void familyHomeWarmCache.read(user.uid, familyId)
      .then(apply)
      .catch((nextError) => {
        if (!cancelled) {
          setHydratedScope(scopeKey);
          setError(nextError);
          setLoading(false);
        }
      });

    return () => { cancelled = true; stopMembers(); };
  }, [familyId, reloadKey, user?.uid,scopeKey]);

  const visible=!!scopeKey&&hydratedScope===scopeKey;
  const visibleMembers=useMemo(()=>visible?members:[],[visible,members]);
  const memberByUid = useMemo(
    () => new Map(visibleMembers.map((member) => [member.uid, member])),
    [visibleMembers],
  );

  const membersValue = useMemo<FamilyMembersRealtimeValue>(() => ({
    scopeKey:visible?scopeKey:null,
    familyId:visible?familyId:null,
    members:visibleMembers,
    memberByUid,
    loading:!!scopeKey&&(!visible||loading),
    error:visible?error:null,
    retryRealtime: reloadCache,
  }), [error, familyId, loading, memberByUid, visibleMembers, reloadCache,scopeKey,visible]);

  const momentsValue = useMemo<FamilyMomentsRealtimeValue>(() => ({
    familyId:visible?familyId:null,
    page:visible?momentsPage:EMPTY_MOMENT_PAGE,
    loading:!!scopeKey&&(!visible||loading),
    error:visible?error:null,
    retryRealtime: reloadCache,
  }), [error, familyId, loading, momentsPage, reloadCache,visible,scopeKey]);

  const eventsValue = useMemo<FamilyEventsRealtimeValue>(() => ({
    familyId:visible?familyId:null,
    upcomingPage:visible?upcomingPage:EMPTY_EVENT_PAGE,
    upcomingLoading:!!scopeKey&&(!visible||loading),
    upcomingError:visible?error:null,
    yearlyEvents:visible?yearlyEvents:[],
    yearlyLoading:!!scopeKey&&(!visible||loading),
    yearlyError:visible?error:null,
    retryRealtime: reloadCache,
  }), [error, familyId, loading, reloadCache, upcomingPage, yearlyEvents,visible,scopeKey]);

  return (
    <FamilyMembersRealtimeContext.Provider value={membersValue}>
      <FamilyMomentsRealtimeContext.Provider value={momentsValue}>
        <FamilyEventsRealtimeContext.Provider value={eventsValue}>
          {children}
        </FamilyEventsRealtimeContext.Provider>
      </FamilyMomentsRealtimeContext.Provider>
    </FamilyMembersRealtimeContext.Provider>
  );
};

export const useFamilyMembersRealtime = () => useContext(FamilyMembersRealtimeContext);
export const useFamilyMomentsRealtime = () => useContext(FamilyMomentsRealtimeContext);
export const useFamilyEventsRealtime = () => useContext(FamilyEventsRealtimeContext);

// Verified application authorization identity, independent of cache hydration.
// No persisted key or new permission proof. Unverified callers retain legacy ownership.
export function useVerifiedFamilyQueryScope(familyId:string|null|undefined){
  const {user,activeFamilyId,activeMembership,profileStatus,membershipStatus,singleSessionStatus,learningSessionEpoch}=useAuth();
  return familyId&&activeFamilyId===familyId&&user?.uid&&activeMembership?.role&&learningSessionEpoch&&profileStatus==="ready"&&membershipStatus==="ready"&&(singleSessionStatus==="active"||singleSessionStatus==="off")
    ?JSON.stringify([user.uid,familyId,learningSessionEpoch,activeMembership.role,activeMembership.joinedAt??null]):null;
}
