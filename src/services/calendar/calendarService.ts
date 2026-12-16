import type { CreateEventInput, UpdateEventInput, FamilyEvent } from "../../types";
import { eventService } from "../event/eventService";
import { DATA_LIMITS } from "../../constants/dataLimits";
import { subscribeSharedRealtime } from "../realtime/sharedRealtimeRegistry";

/** Calendar stays a thin facade so event domain logic has a single source of truth. */
export const calendarService = {
  newEventId: (familyId: string) => eventService.newEventId(familyId),
  createEvent: (familyId: string, input: CreateEventInput, id?: string) => eventService.create(familyId, input, id),
  getEvent: (familyId: string, eventId: string) => eventService.getById(familyId, eventId),
  subscribeEvent: eventService.subscribeById,
  listEvents: (familyId: string) => eventService.list(familyId),
  listMonth: (familyId: string, month: number, year?: number) => eventService.listByMonth(familyId, month, year),
  subscribeMonth: eventService.subscribeMonth,
  subscribeMonthRegular: eventService.subscribeMonthRegular,
  subscribeUpcoming: eventService.subscribeUpcoming,
  subscribePast: eventService.subscribePast,
  subscribeYearly: eventService.subscribeYearly,
  listMoreUpcoming: eventService.listMoreUpcoming,
  listMorePast: eventService.listMorePast,
  updateEvent: (familyId: string, eventId: string, data: UpdateEventInput) => eventService.update(familyId, eventId, data),
  deleteEvent: (familyId: string, eventId: string) => eventService.delete(familyId, eventId),
};

// Identical yearly query across Home and Planner. Never merge different scopes or bounds.
export function yearlyEventRealtimeKey(scope:string|null,familyId:string,legacyKey:string){
  return scope?JSON.stringify(["event-yearly",scope,familyId,"recurrence","==","yearly",DATA_LIMITS.events.yearlyRecurring]):legacyKey;
}

export function subscribeSharedYearlyEvents(familyId:string,scope:string|null,legacyKey:string,legacyName:string,options:{onData:(events:FamilyEvent[])=>void;onError:(error:unknown)=>void;keepAliveMs:number}){
  return subscribeSharedRealtime<FamilyEvent[]>({
    key:yearlyEventRealtimeKey(scope,familyId,legacyKey),listenerName:scope?"event-yearly":legacyName,
    start:(onData,onError)=>calendarService.subscribeYearly(familyId,onData,onError),
    ...options,
  });
}
