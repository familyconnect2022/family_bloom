import type { MomentPost } from "../../types/moments";

type CachedMoment = {
  post?: MomentPost;
  promise?: Promise<MomentPost | null>;
  expiresAt: number;
};

const cache = new Map<string, CachedMoment>();
const TTL_MS = 60_000;
let scope: {familyId:string;identity:string}|null=null;
const keyFor = (familyId: string, momentId: string) => JSON.stringify([familyId,momentId]);
const matches=(post:MomentPost|null,familyId:string,momentId:string):post is MomentPost=>
  !!post&&post.id===momentId&&post.familyId===familyId&&post.moderationStatus!=="hidden";

const readValid = (familyId: string, momentId: string) => {
  if(scope?.familyId!==familyId)return null;
  const key = keyFor(familyId, momentId);
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry;
};

export const momentDeepLinkCache = {
  setScope(familyId:string|null,identity:string|null) {
    if(scope?.familyId===familyId&&scope?.identity===identity)return;
    cache.clear();
    scope=familyId&&identity?{familyId,identity}:null;
  },
  put(familyId: string, post: MomentPost) {
    if(scope?.familyId!==familyId||!matches(post,familyId,post.id))return;
    cache.set(keyFor(familyId, post.id), { post, expiresAt: Date.now() + TTL_MS });
  },

  get(familyId: string, momentId: string): MomentPost | null {
    return readValid(familyId, momentId)?.post ?? null;
  },

  getPending(familyId: string, momentId: string): Promise<MomentPost | null> | null {
    return readValid(familyId, momentId)?.promise ?? null;
  },

  prefetch(
    familyId: string,
    momentId: string,
    loader: () => Promise<MomentPost | null>,
  ): Promise<MomentPost | null> {
    const owner=scope;
    if(!owner||owner.familyId!==familyId)return Promise.resolve(null);
    const existing=readValid(familyId,momentId);
    if(existing?.post)return Promise.resolve(existing.post);
    if(existing?.promise)return existing.promise;
    const key=keyFor(familyId,momentId);
    const entry:CachedMoment={expiresAt:Date.now()+TTL_MS};
    const current=()=>scope===owner&&readValid(familyId,momentId)===entry;
    const promise=Promise.resolve().then(()=>current()?loader():null).then(post=>{
      if(!current())return null;
      if(!matches(post,familyId,momentId)){cache.delete(key);return null;}
      cache.set(key,{post,expiresAt:Date.now()+TTL_MS});
      return post;
    }).catch(error=>{
      if(!current())return null;
      cache.delete(key);
      throw error;
    });
    entry.promise=promise;
    cache.set(key,entry);
    return promise;
  },

  clear(familyId: string, momentId: string) {
    cache.delete(keyFor(familyId, momentId));
  },
};
