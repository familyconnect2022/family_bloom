import AsyncStorage from "@react-native-async-storage/async-storage";
import {isCacheFresh} from "../performance/cachePolicy.cjs";
import type { FamilyEvent, FamilyMember, MomentPost } from "../../types";

const PREFIX = "family-bloom:feature-cache:v2";
const LEGACY_PREFIX = "family-bloom:home-warm:v1";
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

type FamilyHomeWarmRecord = {
  version: 2;
  uid: string;
  familyId: string;
  updatedAt: number;
  featureUpdatedAt: Record<CacheFeature,number|null>;
  diskHydrated:boolean;
  members: FamilyMember[];
  upcomingEvents: FamilyEvent[];
  upcomingHasMore: boolean;
  yearlyEvents: FamilyEvent[];
  moments: MomentPost[];
  momentsHaveMore: boolean;
};

type FamilyHomeWarmPatch = Partial<Pick<
  FamilyHomeWarmRecord,
  "members" | "upcomingEvents" | "upcomingHasMore" | "yearlyEvents" | "moments" | "momentsHaveMore"
>>;

type CacheFeature = "members" | "events" | "moments";
type FeatureEnvelope<T> = { version: 2; uid: string; familyId: string; updatedAt: number; data: T };

const memory = new Map<string, FamilyHomeWarmRecord>();
const MAX_MEMORY_FAMILY_RECORDS = 4;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingReads = new Map<string, {uid:string;promise:Promise<FamilyHomeWarmRecord|null>}>();
const pendingWrites = new Map<string, {uid:string;promise:Promise<void>}>();
const clearing = new Map<string, Promise<void>>();
type MemberObserver=(members:FamilyMember[],invalidated?:boolean)=>void;
const memberObservers = new Map<string, Set<MemberObserver>>();
const deniedMembers = new Set<string>();
// A write fence is scoped by account and family; identity prevents old finally
// blocks from restoring state after clearUser/logout.
const memberMutations=new Map<string,{count:number}>();
const recordKey = (uid: string, familyId: string) => `${uid}:${familyId}`;
const featureKey = (uid: string, familyId: string, feature: CacheFeature) => `${PREFIX}:${uid}:${familyId}:${feature}`;
const legacyKey = (uid: string, familyId: string) => `${LEGACY_PREFIX}:${uid}:${familyId}`;
const notifyMembers=(uid:string,familyId:string,members:FamilyMember[],invalidated=false)=>{for(const observer of [...(memberObservers.get(recordKey(uid,familyId))??[])]){try{observer(members,invalidated);}catch{console.warn("[BloomCache] member observer failed");}}};

const setBoundedMemoryRecord = (key: string, record: FamilyHomeWarmRecord) => {
  memory.delete(key);
  memory.set(key, record);
  while (memory.size > MAX_MEMORY_FAMILY_RECORDS) {
    const oldest = memory.keys().next();
    if (oldest.done) break;
    memory.delete(oldest.value);
  }
};

const touchMemoryRecord = (key: string) => {
  const record = memory.get(key);
  if (!record) return null;
  const now=Date.now();
  const stamps=record.featureUpdatedAt;
  const expired=(feature:CacheFeature)=>stamps[feature]!==null&&!isCacheFresh(stamps[feature],now,MAX_AGE_MS);
  let next=record;
  if(expired('members'))next={...next,members:[],featureUpdatedAt:{...next.featureUpdatedAt,members:null}};
  if(expired('events'))next={...next,upcomingEvents:[],yearlyEvents:[],upcomingHasMore:false,featureUpdatedAt:{...next.featureUpdatedAt,events:null}};
  if(expired('moments'))next={...next,moments:[],momentsHaveMore:false,featureUpdatedAt:{...next.featureUpdatedAt,moments:null}};
  memory.delete(key);
  memory.set(key, next);
  return next;
};

const emptyRecord = (uid: string, familyId: string): FamilyHomeWarmRecord => ({
  version: 2,
  uid,
  familyId,
  updatedAt: Date.now(),
  featureUpdatedAt:{members:null,events:null,moments:null},
  diskHydrated:false,
  members: [],
  upcomingEvents: [],
  upcomingHasMore: false,
  yearlyEvents: [],
  moments: [],
  momentsHaveMore: false,
});

const validEnvelope = <T,>(value: unknown, uid: string, familyId: string): value is FeatureEnvelope<T> => {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<FeatureEnvelope<T>>;
  return item.version === 2 && item.uid === uid && item.familyId === familyId
    && isCacheFresh(item.updatedAt,Date.now(),MAX_AGE_MS) && "data" in item;
};

const scheduleFeaturePersist = (uid: string, familyId: string, feature: CacheFeature, data: unknown, updatedAt: number, immediate=false) => {
  if(clearing.has(uid))return;
  const key = featureKey(uid, familyId, feature);
  const existing = timers.get(key);
  if (existing) clearTimeout(existing);
  const persist=()=>{
    timers.delete(key);
    const envelope: FeatureEnvelope<unknown> = { version: 2, uid, familyId, updatedAt, data };
    if(clearing.has(uid))return;
    const prior=pendingWrites.get(key)?.promise;
    const promise=Promise.resolve(prior).then(async()=>{
      if(!clearing.has(uid))await AsyncStorage.setItem(key,JSON.stringify(envelope));
    }).catch(()=>undefined);
    const entry={uid,promise};
    pendingWrites.set(key,entry);
    void promise.then(()=>{if(pendingWrites.get(key)===entry)pendingWrites.delete(key);});
  };
  if(immediate)persist();else timers.set(key,setTimeout(persist,500));
};

const parse = (raw: string | null) => {
  if (!raw) return null;
  try { return JSON.parse(raw) as unknown; } catch { return null; }
};

const migrateLegacy = async (uid: string, familyId: string, isCurrent:()=>boolean): Promise<FamilyHomeWarmRecord | null> => {
  try {
    const raw = await AsyncStorage.getItem(legacyKey(uid, familyId));
    if(!isCurrent())return null;
    const legacy = parse(raw) as any;
    if (!legacy || legacy.uid !== uid || legacy.familyId !== familyId || typeof legacy.updatedAt !== "number") return null;
    if (!isCacheFresh(legacy.updatedAt,Date.now(),MAX_AGE_MS)) return null;
    const next: FamilyHomeWarmRecord = {
      ...emptyRecord(uid, familyId),
      members: Array.isArray(legacy.members) ? legacy.members : [],
      upcomingEvents: Array.isArray(legacy.upcomingEvents) ? legacy.upcomingEvents : [],
      upcomingHasMore: !!legacy.upcomingHasMore,
      yearlyEvents: Array.isArray(legacy.yearlyEvents) ? legacy.yearlyEvents : [],
      moments: Array.isArray(legacy.moments) ? legacy.moments : [],
      momentsHaveMore: !!legacy.momentsHaveMore,
      updatedAt: legacy.updatedAt,
      diskHydrated:true,
      featureUpdatedAt:{members:deniedMembers.has(recordKey(uid,familyId))?null:legacy.updatedAt,events:legacy.updatedAt,moments:legacy.updatedAt},
    };
    if(!deniedMembers.has(recordKey(uid,familyId)))scheduleFeaturePersist(uid, familyId, "members", { members: next.members }, next.updatedAt);
    scheduleFeaturePersist(uid, familyId, "events", { upcomingEvents: next.upcomingEvents, upcomingHasMore: next.upcomingHasMore, yearlyEvents: next.yearlyEvents }, next.updatedAt);
    scheduleFeaturePersist(uid, familyId, "moments", { moments: next.moments, momentsHaveMore: next.momentsHaveMore }, next.updatedAt);
    void AsyncStorage.removeItem(legacyKey(uid, familyId)).catch(() => undefined);
    return next;
  } catch { return null; }
};

export const familyHomeWarmCache = {
  peek(uid: string, familyId: string) {
    return clearing.has(uid)?null:touchMemoryRecord(recordKey(uid, familyId));
  },

  read(uid: string, familyId: string):Promise<FamilyHomeWarmRecord|null> {
    if(clearing.has(uid))return Promise.resolve(null);
    const memoryKey = recordKey(uid, familyId);
    const existing = touchMemoryRecord(memoryKey);
    if (existing?.diskHydrated) return Promise.resolve(existing);
    const active=pendingReads.get(memoryKey);
    if(active)return active.promise;
    const entry:{uid:string;promise:Promise<FamilyHomeWarmRecord|null>}={uid,promise:Promise.resolve(null)};
    const isCurrent=()=>pendingReads.get(memoryKey)===entry&&!clearing.has(uid);
    entry.promise=Promise.resolve().then(async()=>{
    try {
      const keys = (["members", "events", "moments"] as CacheFeature[]).map((feature) => featureKey(uid, familyId, feature));
      if(!isCurrent())return null;
      const rows = await AsyncStorage.multiGet(keys);
      if(!isCurrent())return null;
      const envelopes = rows.map(([, raw]) => parse(raw));
      if (!envelopes.some(Boolean)) {
        const migrated = await migrateLegacy(uid, familyId,()=>isCurrent()&&!memory.has(memoryKey));
        if(!isCurrent())return null;
        const newer=touchMemoryRecord(memoryKey);
        if(newer){const next={...newer,diskHydrated:true};setBoundedMemoryRecord(memoryKey,next);return next;}
        if (migrated){if(deniedMembers.has(memoryKey))migrated.members=[];setBoundedMemoryRecord(memoryKey,migrated);}
        return migrated;
      }

      const next = emptyRecord(uid, familyId);
      let newest = 0;
      const membersEnvelope = envelopes[0];
      if (!deniedMembers.has(memoryKey)&&validEnvelope<{ members?: FamilyMember[] }>(membersEnvelope, uid, familyId)) {
        next.members = Array.isArray(membersEnvelope.data?.members) ? membersEnvelope.data.members : [];
        next.featureUpdatedAt.members=membersEnvelope.updatedAt;
        newest = Math.max(newest, membersEnvelope.updatedAt);
      }
      const eventsEnvelope = envelopes[1];
      if (validEnvelope<{ upcomingEvents?: FamilyEvent[]; upcomingHasMore?: boolean; yearlyEvents?: FamilyEvent[] }>(eventsEnvelope, uid, familyId)) {
        next.upcomingEvents = Array.isArray(eventsEnvelope.data?.upcomingEvents) ? eventsEnvelope.data.upcomingEvents : [];
        next.upcomingHasMore = !!eventsEnvelope.data?.upcomingHasMore;
        next.yearlyEvents = Array.isArray(eventsEnvelope.data?.yearlyEvents) ? eventsEnvelope.data.yearlyEvents : [];
        next.featureUpdatedAt.events=eventsEnvelope.updatedAt;
        newest = Math.max(newest, eventsEnvelope.updatedAt);
      }
      const momentsEnvelope = envelopes[2];
      if (validEnvelope<{ moments?: MomentPost[]; momentsHaveMore?: boolean }>(momentsEnvelope, uid, familyId)) {
        next.moments = Array.isArray(momentsEnvelope.data?.moments) ? momentsEnvelope.data.moments : [];
        next.momentsHaveMore = !!momentsEnvelope.data?.momentsHaveMore;
        next.featureUpdatedAt.moments=momentsEnvelope.updatedAt;
        newest = Math.max(newest, momentsEnvelope.updatedAt);
      }
      next.updatedAt = newest || Date.now();
      next.diskHydrated=true;
      // A partial RAM update during hydration supersedes only its own feature.
      // Preserve eligible local data for the other features.
      const live=touchMemoryRecord(memoryKey);
      if(live){
        const stamp=live.featureUpdatedAt;
        if(stamp.members!==null||deniedMembers.has(memoryKey)){next.members=live.members;next.featureUpdatedAt.members=stamp.members;}
        if(stamp.events!==null){next.upcomingEvents=live.upcomingEvents;next.upcomingHasMore=live.upcomingHasMore;next.yearlyEvents=live.yearlyEvents;next.featureUpdatedAt.events=stamp.events;}
        if(stamp.moments!==null){next.moments=live.moments;next.momentsHaveMore=live.momentsHaveMore;next.featureUpdatedAt.moments=stamp.moments;}
        next.updatedAt=Math.max(next.updatedAt,live.updatedAt);
      }
      setBoundedMemoryRecord(memoryKey, next);
      return next;
    } catch {
      return null;
    }
    }).finally(()=>{if(pendingReads.get(memoryKey)===entry)pendingReads.delete(memoryKey);});
    pendingReads.set(memoryKey,entry);
    return entry.promise;
  },

  subscribeMembers(uid:string,familyId:string,observer:MemberObserver){
    const key=recordKey(uid,familyId);
    let listeners=memberObservers.get(key);
    if(!listeners){listeners=new Set();memberObservers.set(key,listeners);}
    const owned=listeners;owned.add(observer);
    return ()=>{owned.delete(observer);if(!owned.size&&memberObservers.get(key)===owned)memberObservers.delete(key);};
  },

  invalidateMembers(uid:string,familyId:string){
    if(!uid||!familyId||clearing.has(uid))return;
    const key=recordKey(uid,familyId);
    // Detach an older disk read before it can restore the denied member list.
    pendingReads.delete(key);
    deniedMembers.add(key);
    const current=memory.get(key);
    if(current)setBoundedMemoryRecord(key,{...current,members:[],featureUpdatedAt:{...current.featureUpdatedAt,members:null}});
    // Keep a tombstone in the feature slot to prevent legacy migration.
    scheduleFeaturePersist(uid,familyId,"members",{members:[]},0,true);
    notifyMembers(uid,familyId,[],true);
  },

  isMemberMutationActive(uid:string,familyId:string){return memberMutations.has(recordKey(uid,familyId));},

  async withMemberMutation<T>(uid:string,familyIds:readonly string[],work:()=>Promise<T>,onState:(familyId:string,suspended:boolean)=>void):Promise<T>{
    if(!uid||clearing.has(uid))throw Error("MEMBER_SCOPE_CHANGED");
    const owned:{familyId:string;key:string;token:{count:number}}[]=[];
    try{
      for(const familyId of new Set(familyIds.filter(Boolean))){
        const key=recordKey(uid,familyId);
        const prior=memberMutations.get(key);
        const token=prior??{count:0};
        token.count++;memberMutations.set(key,token);owned.push({familyId,key,token});
        if(!prior){
          // Reject existing listener replay before any invalidation observer runs.
          onState(familyId,true);
          this.invalidateMembers(uid,familyId);
        }
      }
      // Wait for the existing serialized tombstone write before submitting
      // the remote mutation. Local storage is best-effort, not authorization.
      await Promise.all(owned.map(({familyId})=>pendingWrites.get(featureKey(uid,familyId,"members"))?.promise));
      if(clearing.has(uid)||owned.some(({key,token})=>memberMutations.get(key)!==token))throw Error("MEMBER_SCOPE_CHANGED");
      return await work();
    }finally{
      for(const {familyId,key,token} of owned){
        if(memberMutations.get(key)!==token)continue;
        if(--token.count>0)continue;
        // Unknown commit/failure is also an invalidation. Only a new server
        // confirmed listener response may repopulate this member projection.
        this.invalidateMembers(uid,familyId);
        memberMutations.delete(key);
        onState(familyId,false);
      }
    }
  },

  update(uid: string, familyId: string, patch: FamilyHomeWarmPatch) {
    if (!uid || !familyId || clearing.has(uid)) return;
    const key = recordKey(uid, familyId);
    if("members" in patch&&memberMutations.has(key)){
      const {members:_members,...other}=patch;patch=other;
      if(!Object.keys(patch).length)return;
    }
    const now = Date.now();
    const prior=touchMemoryRecord(key)??emptyRecord(uid,familyId);
    const featureUpdatedAt={...prior.featureUpdatedAt};
    if("members" in patch)featureUpdatedAt.members=now;
    if("upcomingEvents" in patch||"upcomingHasMore" in patch||"yearlyEvents" in patch)featureUpdatedAt.events=now;
    if("moments" in patch||"momentsHaveMore" in patch)featureUpdatedAt.moments=now;
    const next: FamilyHomeWarmRecord = {...prior,...patch,uid,familyId,version:2,updatedAt:now,featureUpdatedAt};
    setBoundedMemoryRecord(key, next);

    if ("members" in patch){deniedMembers.delete(key);scheduleFeaturePersist(uid,familyId,"members",{members:next.members},now);notifyMembers(uid,familyId,next.members);}
    if ("upcomingEvents" in patch || "upcomingHasMore" in patch || "yearlyEvents" in patch) {
      scheduleFeaturePersist(uid, familyId, "events", {
        upcomingEvents: next.upcomingEvents,
        upcomingHasMore: next.upcomingHasMore,
        yearlyEvents: next.yearlyEvents,
      }, now);
    }
    if ("moments" in patch || "momentsHaveMore" in patch) {
      scheduleFeaturePersist(uid, familyId, "moments", { moments: next.moments, momentsHaveMore: next.momentsHaveMore }, now);
    }
  },

  clearUser(uid: string):Promise<void> {
    if (!uid) return Promise.resolve();
    const active=clearing.get(uid);if(active)return active;
    [...memory.keys()].filter((key) => key.startsWith(`${uid}:`)).forEach((key) => memory.delete(key));
    for(const key of deniedMembers)if(key.startsWith(`${uid}:`))deniedMembers.delete(key);
    for(const key of memberMutations.keys())if(key.startsWith(`${uid}:`))memberMutations.delete(key);
    for(const key of memberObservers.keys())if(key.startsWith(`${uid}:`))memberObservers.delete(key);
    for(const [key,entry] of pendingReads)if(entry.uid===uid)pendingReads.delete(key);
    [...timers.entries()].forEach(([key, timer]) => {
      if (!key.startsWith(`${PREFIX}:${uid}:`)) return;
      clearTimeout(timer);
      timers.delete(key);
    });
    const promise=Promise.resolve().then(async()=>{
      // Finish writes already in progress, then delete; queued writes skip clearing users.
      await Promise.all([...pendingWrites.values()].filter(entry=>entry.uid===uid).map(entry=>entry.promise));
      try {
        const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(`${PREFIX}:${uid}:`) || key.startsWith(`${LEGACY_PREFIX}:${uid}:`));
        if (keys.length) await AsyncStorage.multiRemove(keys);
      } catch {
        // Best-effort privacy cleanup; AuthContext clears in-memory sources synchronously.
      }
    }).finally(()=>{if(clearing.get(uid)===promise)clearing.delete(uid);});
    clearing.set(uid,promise);
    return promise;
  },
};
