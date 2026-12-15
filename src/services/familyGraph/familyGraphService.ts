import type {
  FamilyGraphSnapshot,
  FamilyPerson,
  FamilyRelationship,
} from "../../types/familyGraph";
import { AppError } from "../../types/errors";
import { familyGraphRepository } from "./familyGraphRepository";
import {getAuth} from "@react-native-firebase/auth";
import {AppState} from "react-native";
import {personReadScope} from "./personReadScope.cjs";
import { createFamilyGraphQueryEngine } from "./familyGraphQueryEngine";
import type { FamilyGraphQueryRuntimeConfig } from "../../constants/appConfiguration";
import { subscribeSharedRealtime } from "../realtime/sharedRealtimeRegistry";

export type FamilyGraphUnsubscribe = () => void;

// Only explicit display callers may reuse a confirmed short-lived projection.
// Ordinary graph reads and validation retain their existing transport semantics.
const readScoped=<T>(familyId:string,kind:string,work:()=>Promise<T>,options?:{reuse?:boolean;forceServer?:boolean;cacheable?:(value:T)=>boolean})=>{
 const uid=getAuth().currentUser?.uid;
 return personReadScope.read(uid,familyId,kind,async()=>{
  if(!uid||getAuth().currentUser?.uid!==uid)throw Error('AUTH_CHANGED');
  const value=await work();
  if(getAuth().currentUser?.uid!==uid)throw Error('AUTH_CHANGED');
  return value;
 },options);
};
const getPersonDeduped=(familyId:string,personId:string)=>readScoped(familyId,JSON.stringify(['person',personId]),()=>familyGraphRepository.getPerson(familyId,personId));
const listPersonsDeduped=(familyId:string)=>readScoped(familyId,'persons',()=>familyGraphRepository.listPersons(familyId));

/**
 * Read-side Graph Foundation service. Mutations live in familyGraphMutationService.
 * During Direct Firestore Development Mode, Security Rules are the write boundary;
 * the adapter can later switch back to a trusted backend without changing this read side.
 */
export const familyGraphService = {
  /** Pure in-memory query engine over an already-loaded snapshot. No Firestore writes/listeners. */
  createQueryEngine(
    snapshot: FamilyGraphSnapshot,
    configOverrides?: Partial<FamilyGraphQueryRuntimeConfig> | null,
  ) {
    return createFamilyGraphQueryEngine(snapshot, configOverrides);
  },

  async listPersons(familyId: string): Promise<FamilyPerson[]> {
    return listPersonsDeduped(familyId);
  },

  async listDisplayPersons(familyId:string):Promise<FamilyPerson[]> {
    const foreground=AppState.currentState==="active";
    const result=await readScoped(familyId,"display-persons",()=>familyGraphRepository.listPersonsForDisplay(familyId),{reuse:foreground,forceServer:!foreground,cacheable:value=>value.confirmed});
    return result.rows;
  },

  async getPersonsByIds(familyId: string, personIds: readonly string[]): Promise<FamilyPerson[]> {
    const uniqueIds = Array.from(new Set(personIds.map((id) => id.trim()).filter(Boolean)));
    if (!uniqueIds.length) return [];

    // For a normal Moments page this is only a handful of references. If a post
    // intentionally targets a very large group, one collection read is cheaper
    // than launching hundreds of individual document requests.
    if (uniqueIds.length > 80) {
      const wanted = new Set(uniqueIds);
      return (await listPersonsDeduped(familyId)).filter((person) => wanted.has(person.id));
    }

    const persons = await Promise.all(uniqueIds.map((personId) => getPersonDeduped(familyId, personId)));
    return persons.filter((person): person is FamilyPerson => !!person);
  },

  async getSnapshot(familyId: string): Promise<FamilyGraphSnapshot> {
    const [persons, relationships] = await Promise.all([
      listPersonsDeduped(familyId),
      familyGraphRepository.listRelationships(familyId),
    ]);
    return { familyId, persons, relationships };
  },

  async getDefaultFocusPerson(familyId: string, uid: string): Promise<FamilyPerson | null> {
    const link = await familyGraphRepository.getPersonLink(familyId, uid);
    if (!link) return null;

    const person = await familyGraphRepository.getPerson(familyId, link.personId);
    if (!person) throw new AppError("PERSON_NOT_FOUND", "PERSON");
    if (person.familyId !== familyId || person.linkedUid !== uid) {
      throw new AppError("PERSON_INVALID_DATA", "PERSON");
    }
    return person;
  },

  /**
   * Current read transport remains the Phase 6.2 full graph listener and only lives
   * while the Graph screen subscribes. Phase 6.3 bounds DERIVED/RENDER work in memory.
   * We intentionally do not change Firestore schema/index/query transport in 6.3
   * because DG-1 requires a separate approved data decision before that migration.
   */
  watchSnapshot(
    familyId: string,
    onChange: (snapshot: FamilyGraphSnapshot) => void,
    onError?: (error: unknown) => void,
    keepAliveMs = 0,
  ): FamilyGraphUnsubscribe {
    return subscribeSharedRealtime<FamilyGraphSnapshot>({
      key: `family.graph.snapshot:${familyId}`,
      listenerName: "family.graph.snapshot",
      keepAliveMs,
      start: (broadcast, broadcastError) => {
        let latestPersons: FamilyPerson[] | null = null;
        let latestRelationships: FamilyRelationship[] | null = null;
        let closed = false;
        const emit = () => {
          if (closed || latestPersons === null || latestRelationships === null) return;
          broadcast({ familyId, persons: latestPersons, relationships: latestRelationships });
        };
        const reportError = (error: unknown) => {
          if (!closed) broadcastError(error);
        };
        const unsubscribePersons = familyGraphRepository.watchPersons(
          familyId,
          (persons) => { latestPersons = persons; emit(); },
          reportError,
        );
        const unsubscribeRelationships = familyGraphRepository.watchRelationships(
          familyId,
          (relationships) => { latestRelationships = relationships; emit(); },
          reportError,
        );
        return () => {
          closed = true;
          unsubscribePersons();
          unsubscribeRelationships();
        };
      },
      onData: onChange,
      onError,
    });
  },
};
