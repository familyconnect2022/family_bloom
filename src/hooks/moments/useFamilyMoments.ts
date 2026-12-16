import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useFamilyMomentsRealtime, useVerifiedFamilyQueryScope } from "../../context/FamilyRealtimeContext";
import { useTabLiveEffect } from "../../context/TabRuntimeContext";
import { familyHomeWarmCache } from "../../services/bootstrap/familyHomeWarmCache";
import { momentsService } from "../../services/moments/momentsService";
import { createMomentEntityCache } from "../../services/moments/momentEntityCache";
import type { MomentPage, MomentPageCursor, MomentPost } from "../../types/moments";

const emptyMoments:MomentPost[]=[];
const mergeMomentsById = (...groups: MomentPost[][]) => {
  const byId = new Map<string, MomentPost>();
  groups.flat().forEach((item) => byId.set(item.id, item));
  return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

/** Cache-first feed head; the physical head listener exists only while Moments is ACTIVE. */
export const useFamilyMoments = (familyId: string | null | undefined) => {
  const { user } = useAuth();
  const verifiedScope=useVerifiedFamilyQueryScope(familyId);
  const canonicalize=useMemo(()=>createMomentEntityCache(verifiedScope?familyId:null),[verifiedScope,familyId]);
  const [visibleScope,setVisibleScope]=useState<string|null>(null);
  const liveHead=useRef(false);
  const liveTab=useRef(false);
  const shared = useFamilyMomentsRealtime();
  const sharedMatches = !!familyId && shared?.familyId === familyId;
  const [head, setHead] = useState<MomentPost[]>([]);
  const [tail, setTail] = useState<MomentPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const headCursorRef = useRef<MomentPageCursor | null>(null);
  const tailCursorRef = useRef<MomentPageCursor | null>(null);
  const headIdsRef = useRef("");
  const tailLoadedRef = useRef(false);
  const familyVersionRef = useRef(0);
  const bridgeRunningRef = useRef(false);
  const bridgeTokenRef = useRef(0);
  const activeFamilyRef = useRef<string | null | undefined>(familyId);
  const loadMoreInFlightRef = useRef(false);
  activeFamilyRef.current = familyId;

  const applyHeadPage = useCallback((page: MomentPage, currentFamilyId: string, version: number) => {
    if (version !== familyVersionRef.current) return;
    liveHead.current=true;
    setError(null);
    const canonicalItems = canonicalize(page.items);
    const nextIds = canonicalItems.map((item) => item.id).join("|");
    const identitiesChanged = !!headIdsRef.current && nextIds !== headIdsRef.current;
    headIdsRef.current = nextIds;
    headCursorRef.current = page.cursor;
    setHead(canonicalItems);
    setLoading(false);
    if (user?.uid) familyHomeWarmCache.update(user.uid, currentFamilyId, { moments: canonicalItems, momentsHaveMore: page.hasMore });

    if (!tailLoadedRef.current) {
      setHasMore(page.hasMore);
      return;
    }

    // A changed realtime head can move the pagination boundary. Bridge one page
    // only while the surface remains current, then keep the deepest tail cursor.
    if(identitiesChanged){
      ++bridgeTokenRef.current;
      bridgeRunningRef.current=false;
    }
    if (identitiesChanged && page.cursor && !bridgeRunningRef.current) {
      bridgeRunningRef.current = true;
      const bridgeToken = ++bridgeTokenRef.current;
      void momentsService.listMore(currentFamilyId, page.cursor)
        .then((bridge) => {
          if (version !== familyVersionRef.current || bridgeToken!==bridgeTokenRef.current) return;
          const bridgeItems=canonicalize(bridge.items);
          setTail((current) => mergeMomentsById(current,bridgeItems));
          // The bridge fills a moved boundary and must never reopen an exhausted tail.
        })
        .catch((nextError) => {
          if (version === familyVersionRef.current && bridgeToken===bridgeTokenRef.current) setError(nextError);
        })
        .finally(() => {
          if (bridgeToken === bridgeTokenRef.current) bridgeRunningRef.current = false;
        });
    }
  }, [user?.uid,canonicalize]);

  useLayoutEffect(() => {
    ++familyVersionRef.current;
    liveHead.current=false;
    liveTab.current=false;
    setVisibleScope(verifiedScope);
    setHead([]);setTail([]);
    setLoading(!!familyId);
    setLoadingMore(false);setHasMore(false);setError(null);
    headCursorRef.current=null;tailCursorRef.current=null;headIdsRef.current="";
    tailLoadedRef.current=false;
    ++bridgeTokenRef.current;
    bridgeRunningRef.current=false;
    loadMoreInFlightRef.current=false;
    return ()=>{
      ++familyVersionRef.current;
      ++bridgeTokenRef.current;
      liveTab.current=false;
    };
  },[familyId,verifiedScope]);

  // A late warm-cache read may seed a cold view, never replace live pages.
  useEffect(()=>{
    if(!verifiedScope||!familyId||!sharedMatches||!shared?.page||liveHead.current)return;
    const cached=shared.page;
    const items=canonicalize(cached.items);
    setHead(items);
    setLoading(items.length===0);
    setHasMore(cached.hasMore);
    setError(shared.error??null);
    headCursorRef.current=cached.cursor;
    headIdsRef.current=items.map(item=>item.id).join("|");
  },[familyId,verifiedScope,sharedMatches,shared?.page,shared?.error,canonicalize]);

  useTabLiveEffect("moments", (scope) => {
    if (!familyId||!verifiedScope) return;
    const version = ++familyVersionRef.current;
    liveTab.current=true;
    setLoadingMore(false);
    const stop=momentsService.subscribeLatest(
      familyId,
      (page) => {
        if (!scope.isCurrent()) return;
        applyHeadPage(page, familyId, version);
      },
      (nextError) => {
        if (!scope.isCurrent() || version !== familyVersionRef.current) return;
        setError(nextError);
        setLoading(false);
      },
    );
    return ()=>{
      ++familyVersionRef.current;
      ++bridgeTokenRef.current;
      liveTab.current=false;
      bridgeRunningRef.current=false;
      loadMoreInFlightRef.current=false;
      stop();
    };
  }, [applyHeadPage, familyId, verifiedScope, reloadKey]);

  const loadMore = useCallback(async () => {
    if (!familyId || !verifiedScope || !liveTab.current || loadingMore || loadMoreInFlightRef.current || !hasMore) return;
    const cursor = tailCursorRef.current ?? headCursorRef.current;
    if (!cursor) {
      // A cache-only first paint has no Firestore cursor yet. Do not incorrectly
      // erase hasMore; the ACTIVE head sync will provide the cursor shortly.
      return;
    }

    const requestFamilyId = familyId;
    const requestVersion = familyVersionRef.current;
    const requestHeadIds = headIdsRef.current;
    loadMoreInFlightRef.current = true;
    setLoadingMore(true);
    try {
      const page = await momentsService.listMore(requestFamilyId, cursor);
      if (activeFamilyRef.current !== requestFamilyId || familyVersionRef.current !== requestVersion || headIdsRef.current !== requestHeadIds) return;
      tailLoadedRef.current = true;
      const moreItems=canonicalize(page.items);
      setTail((current) => mergeMomentsById(current,moreItems));
      tailCursorRef.current = page.cursor;
      setHasMore(page.hasMore);
    } catch (nextError) {
      if (activeFamilyRef.current === requestFamilyId && familyVersionRef.current === requestVersion && headIdsRef.current === requestHeadIds) setError(nextError);
    } finally {
      if (activeFamilyRef.current === requestFamilyId && familyVersionRef.current === requestVersion) {
        loadMoreInFlightRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [familyId, verifiedScope, hasMore, loadingMore,canonicalize]);

  const moments = useMemo(() => mergeMomentsById(tail, head), [head, tail]);
  const retry = useCallback(() => {
    familyVersionRef.current += 1;
    liveTab.current=false;
    ++bridgeTokenRef.current;
    bridgeRunningRef.current=false;
    loadMoreInFlightRef.current = false;
    setLoadingMore(false);
    setTail([]);
    tailCursorRef.current = null;
    tailLoadedRef.current = false;
    setReloadKey((value) => value + 1);
  }, []);

  const visible=!!verifiedScope&&verifiedScope===visibleScope;
  return { moments:visible?moments:emptyMoments, loading:visible?loading:!!familyId,
    loadingMore:visible&&loadingMore, hasMore:visible&&hasMore, loadMore, retry, error:visible?error:null };
};
