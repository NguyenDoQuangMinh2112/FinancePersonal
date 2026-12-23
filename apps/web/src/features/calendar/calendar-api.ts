import type {
  EventCostLineDto,
  EventDetailDto,
  EventListResponse,
  EventStatus as ApiEventStatus,
  HolidayPlanRequest,
  HolidayPlanResponse,
  UpcomingHolidaysResponse,
} from '@finmate/contracts';
import { apiRequest } from '@/lib/api-client';
import { addDays } from './date-utils';
import type {
  CalendarData,
  CalendarEvent,
  EventCategory,
  EventReminder,
  EventStatus,
} from './types';

/**
 * Adapter between the API event contracts (docs/API_SPECIFICATION.md §9) and the
 * calendar view model. API timestamps are UTC instants; the UI shows local
 * date/time in the user's IANA timezone.
 */

const API_TO_LOCAL_STATUS: Record<string, EventStatus> = {
  PLANNED: 'PLANNED',
  CONFIRMED: 'PLANNED',
  IN_PROGRESS: 'PLANNED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
};

const LOCAL_TO_API_STATUS: Record<EventStatus, ApiEventStatus> = {
  PLANNED: 'PLANNED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  // The API has no POSTPONED status yet; postponed plans map to PLANNED.
  POSTPONED: 'PLANNED',
};

const REMINDER_TO_MINUTES: Record<EventReminder, number | null> = {
  NONE: null,
  AT_START: 0,
  MIN_15: 15,
  HOUR_1: 60,
  DAY_1: 1440,
  WEEK_1: 10080,
};

const MINUTES_TO_REMINDER: Record<number, EventReminder> = {
  0: 'AT_START',
  15: 'MIN_15',
  60: 'HOUR_1',
  1440: 'DAY_1',
  10080: 'WEEK_1',
};

export function moneyStringToNumber(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed);
}

function numberToMoneyInput(value: number): string {
  return String(Math.max(0, Math.round(value)));
}

function localParts(iso: string, timeZone: string): { date: string; time: string } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(iso))) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const hour = map.hour === '24' ? '00' : (map.hour ?? '00');
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${hour}:${map.minute ?? '00'}`,
  };
}

/** Formats a UTC timestamp as a `YYYY-MM-DD` date key in the user's timezone. */
export function localDateKeyInTimeZone(iso: string, timeZone: string): string {
  return localParts(iso, timeZone).date;
}

/** Converts a wall-clock date (`YYYY-MM-DD`) + time (`HH:mm`) in `timeZone` to an ISO instant. */
export function zonedLocalToIso(date: string, time: string, timeZone: string): string {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const local = localParts(new Date(guess).toISOString(), timeZone);
    const [localYear = 1970, localMonth = 1, localDay = 1] = local.date.split('-').map(Number);
    const [localHour = 0, localMinute = 0] = local.time.split(':').map(Number);
    const asUtc = Date.UTC(localYear, localMonth - 1, localDay, localHour, localMinute);
    const difference = target - asUtc;
    if (difference === 0) break;
    guess += difference;
  }
  return new Date(guess).toISOString();
}

export function mapEventDetailToCalendarEvent(
  dto: EventDetailDto,
  timeZone: string,
): CalendarEvent {
  const start = localParts(dto.startAt, timeZone);
  const end = localParts(dto.endAt, timeZone);
  // All-day events from the holiday catalog and drafts end at the next local midnight (exclusive).
  const lastDate =
    dto.allDay && end.time === '00:00' && end.date > start.date ? addDays(end.date, -1) : end.date;
  const endDate = lastDate < start.date ? start.date : lastDate;
  const reminder: EventReminder =
    dto.reminderMinutesBefore === null
      ? 'NONE'
      : (MINUTES_TO_REMINDER[dto.reminderMinutesBefore] ?? 'NONE');

  return {
    id: dto.id,
    title: dto.title,
    ...(dto.description ? { description: dto.description } : {}),
    category: dto.category as EventCategory,
    startDate: start.date,
    endDate,
    startTime: dto.allDay ? '00:00' : start.time,
    endTime: dto.allDay ? '23:59' : end.time,
    allDay: dto.allDay,
    ...(dto.location ? { location: dto.location } : {}),
    status: API_TO_LOCAL_STATUS[dto.status] ?? 'PLANNED',
    reminder,
    ...(dto.notes ? { notes: dto.notes } : {}),
    costLines: dto.costLines.map((line) => ({
      id: line.id,
      title: line.title,
      ...(line.category ? { category: line.category.name, categoryId: line.category.id } : {}),
      plannedAmount: moneyStringToNumber(line.plannedAmount),
      actualAmount: moneyStringToNumber(line.actualAmount),
      ...(line.transaction ? { transaction: line.transaction } : {}),
    })),
    checklist: dto.checklistItems.map((item) => ({
      id: item.id,
      title: item.title,
      ...(item.dueDate ? { dueDate: item.dueDate.slice(0, 10) } : {}),
      done: item.isDone,
    })),
    schedule: dto.scheduleItems.map((item) => {
      const scheduledStart = localParts(item.startAt, timeZone);
      const scheduledEnd = item.endAt ? localParts(item.endAt, timeZone) : null;
      return {
        id: item.id,
        title: item.title,
        start: `${scheduledStart.date}T${scheduledStart.time}`,
        ...(scheduledEnd ? { end: `${scheduledEnd.date}T${scheduledEnd.time}` } : {}),
        ...(item.location ? { location: item.location } : {}),
        ...(item.notes ? { note: item.notes } : {}),
      };
    }),
    createdAt: dto.createdAt,
  };
}

/** Wide range so the planner loads every event (API defaults to current month when omitted). */
const EVENT_LIST_WIDE_FROM = '2000-01-01T00:00:00.000Z';
const EVENT_LIST_WIDE_TO = '2100-01-01T00:00:00.000Z';

export async function fetchCalendarEvents(timeZone: string): Promise<CalendarData> {
  const list = await apiRequest<EventListResponse>('/events', {
    query: { from: EVENT_LIST_WIDE_FROM, to: EVENT_LIST_WIDE_TO },
  });
  const details = await Promise.all(
    list.data.map((summary) => apiRequest<EventDetailDto>(`/events/${summary.id}`)),
  );
  return { events: details.map((detail) => mapEventDetailToCalendarEvent(detail, timeZone)) };
}

/**
 * Deterministic holiday suggestions (`GET /events/upcoming-holidays`) — pure
 * solar/lunar computation on the server, zero LLM calls.
 */
export async function fetchUpcomingHolidays(days: number): Promise<UpcomingHolidaysResponse> {
  return apiRequest<UpcomingHolidaysResponse>('/events/upcoming-holidays', { query: { days } });
}

/**
 * AI holiday planner (`POST /events/ai-plan-holiday`). Only invoked on
 * explicit "Milo lập kế hoạch"; never writes events (the user confirms first).
 */
export async function fetchHolidayPlan(request: HolidayPlanRequest): Promise<HolidayPlanResponse> {
  return apiRequest<HolidayPlanResponse>('/events/ai-plan-holiday', {
    method: 'POST',
    body: request,
  });
}

interface EventCorePayload {
  title: string;
  description: string | null;
  location: string | null;
  category: EventCategory;
  startAt: string;
  endAt: string;
  allDay: boolean;
  status: ApiEventStatus;
  reminderMinutesBefore: number | null;
  notes: string | null;
}

export function buildEventCorePayload(event: CalendarEvent, timeZone: string): EventCorePayload {
  const startAt = zonedLocalToIso(
    event.startDate,
    event.allDay ? '00:00' : event.startTime,
    timeZone,
  );
  let endAt = zonedLocalToIso(event.endDate, event.allDay ? '23:59' : event.endTime, timeZone);
  if (Date.parse(endAt) <= Date.parse(startAt)) {
    endAt = new Date(Date.parse(startAt) + 60 * 60 * 1000).toISOString();
  }
  return {
    title: event.title,
    description: event.description ?? null,
    location: event.location ?? null,
    category: event.category,
    startAt,
    endAt,
    allDay: event.allDay,
    status: LOCAL_TO_API_STATUS[event.status],
    reminderMinutesBefore: REMINDER_TO_MINUTES[event.reminder],
    notes: event.notes ?? null,
  };
}

function schedulePayload(item: CalendarEvent['schedule'][number], timeZone: string) {
  const start = item.start;
  const startAt = zonedLocalToIso(start.slice(0, 10), start.slice(11, 16), timeZone);
  let endAt: string | null = null;
  if (item.end) {
    const candidate = zonedLocalToIso(item.end.slice(0, 10), item.end.slice(11, 16), timeZone);
    endAt = Date.parse(candidate) > Date.parse(startAt) ? candidate : null;
  }
  return {
    title: item.title,
    startAt,
    endAt,
    location: item.location ?? null,
    notes: item.note ?? null,
  };
}

async function syncEventChildren(
  eventId: string,
  base: CalendarEvent,
  next: CalendarEvent,
  timeZone: string,
  resolveId: (id: string) => string,
  idMap: Map<string, string>,
): Promise<void> {
  // --- cost lines ---
  const baseLines = new Map(base.costLines.map((line) => [line.id, line]));
  const resolvedLines = next.costLines.map((line) => ({ raw: line, serverId: resolveId(line.id) }));
  const nextLineIds = new Set(resolvedLines.map((entry) => entry.serverId));
  for (const old of base.costLines) {
    if (!nextLineIds.has(old.id)) {
      await apiRequest<void>(`/event-expenses/${old.id}`, { method: 'DELETE' });
    }
  }
  for (const { raw, serverId } of resolvedLines) {
    const previous = baseLines.get(serverId);
    const categoryId = raw.categoryId ?? null;
    if (!previous) {
      const created = await apiRequest<EventCostLineDto>(`/events/${eventId}/expenses`, {
        method: 'POST',
        body: {
          title: raw.title,
          plannedAmount: numberToMoneyInput(raw.plannedAmount),
          ...(categoryId ? { categoryId } : {}),
        },
      });
      idMap.set(raw.id, created.id);
    } else {
      const changes: Record<string, unknown> = {};
      if (previous.title !== raw.title) changes.title = raw.title;
      if (previous.plannedAmount !== raw.plannedAmount) {
        changes.plannedAmount = numberToMoneyInput(raw.plannedAmount);
      }
      if ((previous.categoryId ?? null) !== categoryId) changes.categoryId = categoryId;
      if (Object.keys(changes).length > 0) {
        await apiRequest<EventCostLineDto>(`/event-expenses/${serverId}`, {
          method: 'PATCH',
          body: changes,
        });
      }
    }
  }

  // --- checklist ---
  const baseChecklist = new Map(base.checklist.map((item) => [item.id, item]));
  const resolvedChecklist = next.checklist.map((item) => ({
    raw: item,
    serverId: resolveId(item.id),
  }));
  const nextChecklistIds = new Set(resolvedChecklist.map((entry) => entry.serverId));
  for (const old of base.checklist) {
    if (!nextChecklistIds.has(old.id)) {
      await apiRequest<void>(`/event-checklist/${old.id}`, { method: 'DELETE' });
    }
  }
  for (const { raw, serverId } of resolvedChecklist) {
    const previous = baseChecklist.get(serverId);
    if (!previous) {
      const created = await apiRequest<{ id: string }>(`/events/${eventId}/checklist`, {
        method: 'POST',
        body: { title: raw.title, dueDate: raw.dueDate ?? null },
      });
      idMap.set(raw.id, created.id);
    } else if (
      previous.title !== raw.title ||
      previous.done !== raw.done ||
      (previous.dueDate ?? null) !== (raw.dueDate ?? null)
    ) {
      await apiRequest(`/event-checklist/${serverId}`, {
        method: 'PATCH',
        body: { title: raw.title, isDone: raw.done, dueDate: raw.dueDate ?? null },
      });
    }
  }

  // --- schedule ---
  const baseSchedule = new Map(base.schedule.map((item) => [item.id, item]));
  const resolvedSchedule = next.schedule.map((item) => ({
    raw: item,
    serverId: resolveId(item.id),
  }));
  const nextScheduleIds = new Set(resolvedSchedule.map((entry) => entry.serverId));
  for (const old of base.schedule) {
    if (!nextScheduleIds.has(old.id)) {
      await apiRequest<void>(`/event-schedule/${old.id}`, { method: 'DELETE' });
    }
  }
  for (const { raw, serverId } of resolvedSchedule) {
    const previous = baseSchedule.get(serverId);
    const payload = schedulePayload(raw, timeZone);
    if (!previous) {
      const created = await apiRequest<{ id: string }>(`/events/${eventId}/schedule`, {
        method: 'POST',
        body: payload,
      });
      idMap.set(raw.id, created.id);
    } else {
      const previousPayload = schedulePayload(previous, timeZone);
      if (JSON.stringify(previousPayload) !== JSON.stringify(payload)) {
        await apiRequest(`/event-schedule/${serverId}`, { method: 'PATCH', body: payload });
      }
    }
  }
}

/**
 * Applies the difference between the last server snapshot and the next local
 * snapshot through the documented event endpoints, in dependency order:
 * deletes → creates/updates → nested cost lines, checklist and schedule.
 * Newly created records register their local id → server id in `idMap` so a
 * queued follow-up save built from optimistic state resolves correctly.
 */
export async function applyCalendarDiff(
  base: CalendarData,
  next: CalendarData,
  timeZone: string,
  idMap: Map<string, string>,
): Promise<void> {
  const resolveId = (id: string) => idMap.get(id) ?? id;
  const baseById = new Map(base.events.map((event) => [event.id, event]));
  const resolvedNext = next.events.map((event) => ({
    raw: event,
    serverId: resolveId(event.id),
  }));
  const nextServerIds = new Set(resolvedNext.map((entry) => entry.serverId));

  for (const old of base.events) {
    if (!nextServerIds.has(old.id)) {
      await apiRequest<void>(`/events/${old.id}`, { method: 'DELETE' });
    }
  }

  for (const { raw, serverId } of resolvedNext) {
    const previous = baseById.get(serverId);
    if (!previous) {
      const created = await apiRequest<EventDetailDto>('/events', {
        method: 'POST',
        body: buildEventCorePayload(raw, timeZone),
      });
      idMap.set(raw.id, created.id);
      const emptyBase: CalendarEvent = {
        ...createdEventShell(raw, created),
        costLines: [],
        checklist: [],
        schedule: [],
      };
      await syncEventChildren(created.id, emptyBase, raw, timeZone, resolveId, idMap);
      continue;
    }

    const previousPayload = buildEventCorePayload(previous, timeZone);
    const nextPayload = buildEventCorePayload(raw, timeZone);
    const changes: Record<string, unknown> = {};
    for (const key of Object.keys(nextPayload) as Array<keyof EventCorePayload>) {
      if (JSON.stringify(previousPayload[key]) !== JSON.stringify(nextPayload[key])) {
        changes[key] = nextPayload[key];
      }
    }
    if (Object.keys(changes).length > 0) {
      await apiRequest<EventDetailDto>(`/events/${serverId}`, { method: 'PATCH', body: changes });
    }
    await syncEventChildren(serverId, previous, raw, timeZone, resolveId, idMap);
  }
}

function createdEventShell(raw: CalendarEvent, created: EventDetailDto): CalendarEvent {
  return {
    ...raw,
    id: created.id,
    createdAt: created.createdAt,
  };
}
