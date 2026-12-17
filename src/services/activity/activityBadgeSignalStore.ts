import { activityService } from "./activityService";
import { smartReminderService } from "./smartReminderService";
import { createKeyedSignalStore } from "../realtime/uiSignalStore";
import type { UserFamilyMembership, UserProfile } from "../../types";

const signal = createKeyedSignalStore(0, 60);
const inFlight = new Map<string, {scope:string; request:Promise<number>}>();

const keyFor = (uid: string) => `activity-badge:${uid}`;

export const activityBadgeSignalStore = {
  keyFor,
  get(uid: string) { return signal.get(keyFor(uid)); },
  subscribe(uid: string, subscriber: () => void) { return signal.subscribe(keyFor(uid), subscriber); },
  set(uid: string, count: number, immediate = false) { inFlight.delete(keyFor(uid)); signal.set(keyFor(uid), Math.max(0, count), { immediate }); },

  refresh(
    uid: string,
    families: UserFamilyMembership[],
    preferences: UserProfile["smartReminderPreferences"] | undefined,
    options?: { force?: boolean },
  ) {
    const key = keyFor(uid);
    const scope = JSON.stringify([families.map(f=>[f.familyId,f.role,f.joinedAt]).sort(),preferences]);
    const existing = inFlight.get(key);
    if (existing?.scope === scope && !options?.force) return existing.request;
    const request = Promise.all(
      families.map(async (membership) => {
        const [activityCount, reminderCount] = await Promise.all([
          activityService.unreadBadgeCount(membership.familyId, uid, { force: options?.force }).catch(() => 0),
          smartReminderService.unreadBadgeCount(membership.familyId, uid, preferences).catch(() => 0),
        ]);
        return activityCount + reminderCount;
      }),
    ).then((counts) => {
      const count = counts.reduce((total, value) => total + value, 0);
      if (inFlight.get(key)?.request === request) signal.set(key, count);
      return count;
    }).finally(() => {
      if (inFlight.get(key)?.request === request) inFlight.delete(key);
    });

    inFlight.set(key, {scope,request});
    return request;
  },

  invalidate(uid?: string) {
    if (!uid) {
      inFlight.clear(); signal.clear(); activityService.invalidateBadgeCache(); smartReminderService.invalidate(); return;
    }
    const key = keyFor(uid);
    signal.clear(key);
    inFlight.delete(key);
  },
};
