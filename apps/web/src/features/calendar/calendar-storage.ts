import { isValidDateKey, isValidTime } from './date-utils';
import { createSeedCalendarData } from './seed-data';
import {
  EVENT_CATEGORY_OPTIONS,
  EVENT_REMINDER_OPTIONS,
  EVENT_STATUS_OPTIONS,
  type CalendarData,
  type CalendarEvent,
  type EventCategory,
  type EventChecklistItem,
  type EventCostLine,
  type EventReminder,
  type EventScheduleItem,
  type EventStatus,
} from './types';

const CALENDAR_STORAGE_PREFIX = 'finmate.preview.calendar.v1:';

/** Fired after this tab writes calendar data so mounted pages refresh immediately. */
export const CALENDAR_UPDATED_EVENT = 'finmate:preview-calendar-updated';

const MAX_MONEY = 1_000_000_000_000;

const CATEGORY_VALUES = EVENT_CATEGORY_OPTIONS.map((option) => option.value);
const STATUS_VALUES = EVENT_STATUS_OPTIONS.map((option) => option.value);
const REMINDER_VALUES = EVENT_REMINDER_OPTIONS.map((option) => option.value);

export function calendarStorageKey(userId: string): string {
  return `${CALENDAR_STORAGE_PREFIX}${userId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function nonNegativeMoney(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_MONEY) {
    return null;
  }
  return Math.round(value);
}

function parseCostLine(value: unknown): EventCostLine | null {
  if (!isRecord(value)) return null;
  const { id, title } = value;
  if (typeof id !== 'string' || !id) return null;
  if (typeof title !== 'string' || !title.trim()) return null;
  const plannedAmount = nonNegativeMoney(value.plannedAmount);
  const actualAmount = nonNegativeMoney(value.actualAmount ?? 0);
  if (plannedAmount === null || actualAmount === null) return null;
  return {
    id,
    title,
    ...(optionalText(value.category) ? { category: optionalText(value.category) } : {}),
    ...(optionalText(value.categoryId) ? { categoryId: optionalText(value.categoryId) } : {}),
    plannedAmount,
    actualAmount,
  };
}

function parseChecklistItem(value: unknown): EventChecklistItem | null {
  if (!isRecord(value)) return null;
  const { id, title } = value;
  if (typeof id !== 'string' || !id) return null;
  if (typeof title !== 'string' || !title.trim()) return null;
  let dueDate: string | undefined;
  if (typeof value.dueDate === 'string' && value.dueDate) {
    if (!isValidDateKey(value.dueDate)) return null;
    dueDate = value.dueDate;
  }
  return {
    id,
    title,
    ...(dueDate ? { dueDate } : {}),
    done: value.done === true,
  };
}

function isValidDateTimeKey(value: string): boolean {
  const [date, time] = value.split('T');
  return Boolean(date && time && isValidDateKey(date) && isValidTime(time));
}

function parseScheduleItem(value: unknown): EventScheduleItem | null {
  if (!isRecord(value)) return null;
  const { id, title, start } = value;
  if (typeof id !== 'string' || !id) return null;
  if (typeof title !== 'string' || !title.trim()) return null;
  if (typeof start !== 'string' || !isValidDateTimeKey(start)) return null;
  let end: string | undefined;
  if (typeof value.end === 'string' && value.end) {
    if (!isValidDateTimeKey(value.end) || value.end < start) return null;
    end = value.end;
  }
  return {
    id,
    title,
    start,
    ...(end ? { end } : {}),
    ...(optionalText(value.location) ? { location: optionalText(value.location) } : {}),
    ...(optionalText(value.note) ? { note: optionalText(value.note) } : {}),
  };
}

function parseEvent(value: unknown): CalendarEvent | null {
  if (!isRecord(value)) return null;
  const { id, title, startDate, endDate, startTime, endTime, createdAt } = value;
  if (typeof id !== 'string' || !id) return null;
  if (typeof title !== 'string' || !title.trim()) return null;
  if (
    typeof value.category !== 'string' ||
    !CATEGORY_VALUES.includes(value.category as EventCategory)
  ) {
    return null;
  }
  if (typeof value.status !== 'string' || !STATUS_VALUES.includes(value.status as EventStatus)) {
    return null;
  }
  if (
    typeof value.reminder !== 'string' ||
    !REMINDER_VALUES.includes(value.reminder as EventReminder)
  ) {
    return null;
  }
  if (typeof startDate !== 'string' || !isValidDateKey(startDate)) return null;
  if (typeof endDate !== 'string' || !isValidDateKey(endDate) || endDate < startDate) return null;
  if (typeof startTime !== 'string' || !isValidTime(startTime)) return null;
  if (typeof endTime !== 'string' || !isValidTime(endTime)) return null;
  if (typeof createdAt !== 'string') return null;

  const costLines = Array.isArray(value.costLines)
    ? value.costLines.flatMap((entry): EventCostLine[] => {
        const line = parseCostLine(entry);
        return line ? [line] : [];
      })
    : [];
  const checklist = Array.isArray(value.checklist)
    ? value.checklist.flatMap((entry): EventChecklistItem[] => {
        const item = parseChecklistItem(entry);
        return item ? [item] : [];
      })
    : [];
  const schedule = Array.isArray(value.schedule)
    ? value.schedule.flatMap((entry): EventScheduleItem[] => {
        const item = parseScheduleItem(entry);
        return item ? [item] : [];
      })
    : [];

  const description = optionalText(value.description);
  const location = optionalText(value.location);
  const notes = optionalText(value.notes);

  return {
    id,
    title,
    ...(description ? { description } : {}),
    category: value.category as EventCategory,
    startDate,
    endDate,
    startTime,
    endTime,
    allDay: value.allDay === true,
    ...(location ? { location } : {}),
    status: value.status as EventStatus,
    reminder: value.reminder as EventReminder,
    ...(notes ? { notes } : {}),
    costLines,
    checklist,
    schedule,
    createdAt,
  };
}

/** Loads per-user preview calendar data; missing or corrupt records start from the demo seed. */
export function loadCalendarData(userId: string): CalendarData {
  const fallback = createSeedCalendarData();
  try {
    const raw = window.localStorage.getItem(calendarStorageKey(userId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || !Array.isArray(parsed.events)) return fallback;
    const events = parsed.events.flatMap((entry): CalendarEvent[] => {
      const event = parseEvent(entry);
      return event ? [event] : [];
    });
    return { events };
  } catch {
    return fallback;
  }
}

export function saveCalendarData(userId: string, data: CalendarData): void {
  try {
    window.localStorage.setItem(calendarStorageKey(userId), JSON.stringify(data));
  } catch {
    // Storage may be unavailable (private mode/quota); the in-memory view still works.
  }
}
