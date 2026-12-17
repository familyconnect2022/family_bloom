import {mark} from "../performance/dataInspector.cjs";
import {isAuthorizationError} from "../performance/cachePolicy.cjs";
import {notifyData,notifyError,stopListener} from "../performance/listenerDelivery.cjs";
import { metroTestLogsEnabled } from "../../diagnostics/metroLogging";
type Subscriber<T> = {
  onData: (value: T) => void;
  onError?: (error: unknown) => void;
};

type SharedEntry<T> = {
  subscribers: Map<number, Subscriber<T>>;
  stop?: () => void;
  disposeTimer?: ReturnType<typeof setTimeout>;
  hasValue: boolean;
  lastValue?: T;
  hasError: boolean;
  lastError?: unknown;
  listenerName: string;
  physicalStarts: number;
  createdAt: number;
  start: SharedSubscribeOptions<T>["start"];
  generation: number;
  suspended: boolean;
  running: boolean;
  starting: boolean;
  stopping: boolean;
  terminalOnError: boolean;
};

type SharedSubscribeOptions<T> = {
  key: string;
  listenerName?: string;
  start: (onData: (value: T) => void, onError: (error: unknown) => void, isCurrent:()=>boolean) => (() => void) | undefined | null;
  onData: (value: T) => void;
  onError?: (error: unknown) => void;
  /** Keep the underlying listener alive briefly after the last subscriber leaves. */
  keepAliveMs?: number;
  /** A new entry may be created while its scoped write is in flight. */
  suspended?: boolean;
  /** Firestore onSnapshot errors are terminal for these adapters. */
  terminalOnError?: boolean;
};

const entries = new Map<string, SharedEntry<unknown>>();
let subscriberSequence = 1;
let physicalStartSequence = 0;

const terminal=<T,>(entry:SharedEntry<T>)=>entry.hasError&&(entry.terminalOnError||isAuthorizationError(entry.lastError));
function stopEntry<T>(entry:SharedEntry<T>){
  // Fence queued SDK callbacks before unsubscribe, including synchronous callbacks.
  entry.generation++;entry.running=false;
  const stop=entry.stop;entry.stop=undefined;
  if(stop){entry.stopping=true;mark("listenerStop");try{stopListener(stop);}finally{entry.stopping=false;}}
}
function startEntry<T>(key:string,entry:SharedEntry<T>){
  const ownsEntry=()=>entries.get(key) as SharedEntry<T>|undefined;
  if(ownsEntry()!==entry||entry.suspended||entry.running||entry.starting||entry.stopping||!entry.subscribers.size||terminal(entry))return;
  const generation=++entry.generation;
  entry.starting=true;entry.running=true;
  const sameTransport=()=>ownsEntry()===entry&&entry.generation===generation&&!entry.suspended;
  const isCurrent=()=>sameTransport()&&!terminal(entry);
  const broadcastData=(value:T)=>{
    if(!isCurrent())return;
    entry.hasValue=true;entry.lastValue=value;entry.hasError=false;entry.lastError=undefined;
    for(const [id,subscriber] of [...entry.subscribers]){
      if(!isCurrent()||!entry.subscribers.has(id))continue;
      notifyData(subscriber.onData,subscriber.onError,value);
    }
  };
  const broadcastError=(error:unknown)=>{
    if(!isCurrent())return;
    const denied=entry.terminalOnError||isAuthorizationError(error);
    if(denied){entry.hasValue=false;entry.lastValue=undefined;}
    entry.hasError=true;entry.lastError=error;
    if(denied)stopEntry(entry);
    // stopEntry deliberately changes the transport generation; still deliver
    // this terminal denial to the subscribers of the exact current entry.
    for(const [id,subscriber] of [...entry.subscribers]){
      if(ownsEntry()!==entry||!entry.subscribers.has(id)||(!denied&&!sameTransport()))continue;
      notifyError(subscriber.onError,error);
    }
  };
  try{
    physicalStartSequence++;entry.physicalStarts++;mark("listenerStart");
    const rawStop=entry.start(broadcastData,broadcastError,isCurrent)??undefined;
    if(isCurrent())entry.stop=rawStop;
    else if(rawStop){mark("listenerStop");stopListener(rawStop);}
  }catch(error){
    if(isCurrent()){
      entries.delete(key);entry.running=false;
      const failed=[...entry.subscribers.values()];entry.subscribers.clear();
      for(const subscriber of failed)notifyError(subscriber.onError,error);
    }
  }finally{
    entry.starting=false;
    // A synchronous callback can suspend and resume during start(). Only
    // reopen after the superseded transport has returned and been stopped.
    if(ownsEntry()===entry&&entry.generation!==generation&&!entry.suspended&&!terminal(entry))startEntry(key,entry);
  }
}

/** Pause only matching query owners without dropping logical subscribers.
 * Resumption starts one new physical listener; a denied entry stays terminal.
 */
export function setSharedRealtimeSuspendedWhere(matches:(key:string)=>boolean,suspended:boolean){
  for(const [key,entry] of [...entries]){
    if(!matches(key)||entries.get(key)!==entry||terminal(entry)||entry.suspended===suspended)continue;
    entry.suspended=suspended;
    if(suspended){
      entry.hasValue=false;entry.lastValue=undefined;
      entry.hasError=false;entry.lastError=undefined;
      stopEntry(entry);
      // A synchronous unsubscribe may trigger a reentrant resume.
      if(!entry.suspended)startEntry(key,entry);
    }else startEntry(key,entry);
  }
}

/**
 * Ref-counted Firestore listener pool for identical bounded queries.
 *
 * A14 contract: one stable query key owns at most ONE physical listener. Every
 * screen/provider is a logical subscriber only. This registry is deliberately
 * runtime-only; persisted boot/layout caches live in their own services.
 */
export function subscribeSharedRealtime<T>({
  key,
  listenerName,
  start,
  onData,
  onError,
  keepAliveMs = 0,
  suspended = false,
  terminalOnError = false,
}: SharedSubscribeOptions<T>): () => void {
  const resolvedName = listenerName?.trim() || key;
  let entry = entries.get(key) as SharedEntry<T> | undefined;
  if (!entry) {
    entry = {
      subscribers: new Map<number, Subscriber<T>>(),
      hasValue: false,
      hasError: false,
      listenerName: resolvedName,
      physicalStarts: 0,
      createdAt: Date.now(),
      start,generation:0,suspended,running:false,starting:false,stopping:false,terminalOnError,
    };
    entries.set(key, entry as SharedEntry<unknown>);
  } else if (metroTestLogsEnabled && entry.listenerName !== resolvedName) {
    console.warn(`[FirebaseRegistry] query key '${key}' reused by '${resolvedName}' (owner '${entry.listenerName}').`);
  }

  if (entry.disposeTimer) {
    clearTimeout(entry.disposeTimer);
    entry.disposeTimer = undefined;
  }

  // The key can be reused after a scope reset; callbacks must belong to this exact entry.
  const ownedEntry = entry;
  const subscriberId = subscriberSequence++;
  entry.subscribers.set(subscriberId, { onData, onError });
  mark("listenerAcquire");

  if (entry.hasValue) notifyData(onData,onError,entry.lastValue as T);
  if (entries.get(key)===ownedEntry && entry.hasError) notifyError(onError,entry.lastError);

  startEntry(key,ownedEntry);

  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    const current = entries.get(key) as SharedEntry<T> | undefined;
    if (!current || current !== ownedEntry) return;
    if (!current.subscribers.delete(subscriberId)) return;
    mark("listenerRelease");
    if (current.subscribers.size > 0) return;

    const dispose = () => {
      const latest = entries.get(key) as SharedEntry<T> | undefined;
      if (!latest || latest !== current || latest.subscribers.size > 0) return;
      entries.delete(key);
      latest.disposeTimer = undefined;
      stopEntry(latest);
    };

    if (keepAliveMs > 0) {
      current.disposeTimer = setTimeout(dispose, keepAliveMs);
      return;
    }
    dispose();
  };
}

// Diagnostics export aggregate counts only, never keys, payloads or user IDs.
export function readListenerSnapshot(detail=false){
  const ownership:Array<{kind:string;subscribers:number;running:boolean}>=[];
  const kinds=new Set(['home.whispers.inbox','home.time_capsules.recipient','home.time_capsules.created','family.graph.snapshot','home.moments.latest','event-yearly','moment-comments','moments.moderation_hidden','planner.moderation_hidden']);
  let active=0,subscribers=0,idle=0,suspended=0;
  for(const entry of entries.values()){
    if(detail)ownership.push({kind:kinds.has(entry.listenerName)?entry.listenerName:'other',subscribers:entry.subscribers.size,running:!!entry.running});
    subscribers+=entry.subscribers.size;
    if(entry.suspended)suspended++;
    if(entry.running){
      active++;
      if(!entry.subscribers.size)idle++;
    }
  }
  return {active,subscribers,idle,suspended,...(detail?{ownership}:{})};
}

export type SharedRealtimeRegistryRow = {
  key: string;
  listenerName: string;
  subscribers: number;
  physicalStarts: number;
  hasValue: boolean;
  ageMs: number;
};

export const getSharedRealtimeRegistrySnapshot = (): SharedRealtimeRegistryRow[] =>
  [...entries.entries()]
    .map(([key, entry]) => ({
      key,
      listenerName: entry.listenerName,
      subscribers: entry.subscribers.size,
      physicalStarts: entry.physicalStarts,
      hasValue: entry.hasValue,
      ageMs: Math.max(0, Date.now() - entry.createdAt),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));

/** Account/family boundary cleanup. Safe in production; consumers will recreate on demand. */
export const resetSharedRealtimeRegistry = () => {
  const previous = [...entries.values()];
  // Detach all entries before invoking SDK unsubscribe, including synchronous callbacks.
  entries.clear();
  previous.forEach((entry) => {
    if (entry.disposeTimer) clearTimeout(entry.disposeTimer);
    entry.subscribers.clear();
    stopEntry(entry);
  });
};

export const sharedRealtimeRegistryDebug = {
  activeKeys: () => [...entries.keys()].sort(),
  snapshot: getSharedRealtimeRegistrySnapshot,
  physicalStarts: () => physicalStartSequence,
  clearForTests: resetSharedRealtimeRegistry,
};
