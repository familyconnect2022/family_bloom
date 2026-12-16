import type { MomentPost } from "../../types/moments";

const MAX_MOMENTS_PER_FAMILY = 600;

// MomentPost is normalized plain data. A timestamp and attachment count alone
// miss replacements, comment/reaction changes, and audience changes.
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((item,i) => sameValue(item,b[i]));
  }
  if (Array.isArray(b)) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key =>
    Object.prototype.hasOwnProperty.call(right,key) && sameValue(left[key],right[key]));
}

// One instance per verified feed. The hook replaces it on any scope change.
// No module-level references to a previous account, membership or session.
export function createMomentEntityCache(familyId: string | null | undefined) {
  const entries = new Map<string,MomentPost>();
  return (items: MomentPost[]): MomentPost[] => {
    const result: MomentPost[] = [];
    if (!familyId) return result;
    for (const item of items) {
      if (!item.id || item.familyId !== familyId) continue;
      if (item.moderationStatus === "hidden") {
        entries.delete(item.id);
        continue;
      }
      const current=entries.get(item.id);
      if (current && current.updatedAt === item.updatedAt && sameValue(current,item)) {
        result.push(current);
        continue;
      }
      entries.delete(item.id);
      entries.set(item.id,item);
      if(entries.size>MAX_MOMENTS_PER_FAMILY){
        const first=entries.keys().next();
        if(!first.done)entries.delete(first.value);
      }
      result.push(item);
    }
    return result;
  };
}
