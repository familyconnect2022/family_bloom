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
};

type SharedSubscribeOptions<T> = {
  key: string;
  listenerName?: string;
  start: (onData: (value: T) => void, onError: (error: unknown) => void, isCurrent:()=>boolean) => (() => void) | undefined | null;
  onData: (value: T) => void;
  onError?: (error: unknown) => void;
  /** Keep the underlying listener alive briefly after the last subscriber leaves. */
  keepAliveMs?: number;
};

const entries = new Map<string, SharedEntry<unknown>>();
let subscriberSequence = 1;
let physicalStartSequence = 0;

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
}: SharedSubscribeOptions<T>): () => void {
  const resolvedName = listenerName?.trim() || key;
  let entry = entries.get(key) as SharedEntry<T> | undefined;
  const isNewEntry = !entry;
  if (!entry) {
    entry = {
      subscribers: new Map<number, Subscriber<T>>(),
      hasValue: false,
      hasError: false,
      listenerName: resolvedName,
      physicalStarts: 0,
      createdAt: Date.now(),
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

  if (isNewEntry) {
    const broadcastData = (value: T) => {
      const current = entries.get(key) as SharedEntry<T> | undefined;
      if (!current || current !== ownedEntry || (current.hasError&&isAuthorizationError(current.lastError))) return;
      current.hasValue = true;
      current.lastValue = value;
      current.hasError = false;
      current.lastError = undefined;
      for(const [id,subscriber] of [...current.subscribers]){
        if(entries.get(key)!==current||!current.subscribers.has(id)||(current.hasError&&isAuthorizationError(current.lastError)))continue;
        notifyData(subscriber.onData,subscriber.onError,value);
      }
    };
    const broadcastError = (error: unknown) => {
      const current = entries.get(key) as SharedEntry<T> | undefined;
      if (!current || current !== ownedEntry) return;
      if(current.hasError&&isAuthorizationError(current.lastError))return;
      const terminal=isAuthorizationError(error);
      if(terminal){current.hasValue=false;current.lastValue=undefined;}
      current.hasError = true;
      current.lastError = error;
      if(terminal&&current.stop){const stop=current.stop;current.stop=undefined;mark("listenerStop");stopListener(stop);}
      for(const [id,subscriber] of [...current.subscribers]){
        if(entries.get(key)!==current||!current.subscribers.has(id))continue;
        notifyError(subscriber.onError,error);
      }
    };

    try {
      physicalStartSequence += 1;
      entry.physicalStarts += 1;
      mark("listenerStart");
      // A transport adapter must fence side effects (e.g. cache writes), not only delivery.
      const isCurrent=()=>entries.get(key)===ownedEntry&&!(ownedEntry.hasError&&isAuthorizationError(ownedEntry.lastError));
      const rawStop = start(broadcastData, broadcastError, isCurrent) ?? undefined;
      if (entries.get(key) === ownedEntry && !(ownedEntry.hasError&&isAuthorizationError(ownedEntry.lastError))) {
        ownedEntry.stop = rawStop ?? undefined;
      } else if (rawStop) {
        // A synchronous callback may have reset the registry during start().
        mark("listenerStop");
        stopListener(rawStop);
      }
    } catch (error) {
      if (entries.get(key) === ownedEntry) entries.delete(key);
      const failed=[...ownedEntry.subscribers.values()];
      ownedEntry.subscribers.clear();
      for(const subscriber of failed)notifyError(subscriber.onError,error);
      return () => {};
    }
  }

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
      if(latest.stop)mark("listenerStop");
      stopListener(latest.stop);
    };

    if (keepAliveMs > 0) {
      current.disposeTimer = setTimeout(dispose, keepAliveMs);
      return;
    }
    dispose();
  };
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
    if(entry.stop)mark("listenerStop");
    stopListener(entry.stop);
  });
};

export const sharedRealtimeRegistryDebug = {
  activeKeys: () => [...entries.keys()].sort(),
  snapshot: getSharedRealtimeRegistrySnapshot,
  physicalStarts: () => physicalStartSequence,
  clearForTests: resetSharedRealtimeRegistry,
};
