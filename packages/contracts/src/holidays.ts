import { z } from 'zod';
import { AGENT_CAPTURE_STATUSES, AGENT_MAX_INPUT_CHARS } from './assistant';
import { paginationQueryShape, type PaginatedResponse } from './common';
import {
  eventCategorySchema,
  eventReminderMinutesSchema,
  isoTimestampSchema,
  type EventCategory,
  type EventDetailDto,
  type EventSummaryDto,
} from './events';

/**
 * D20 — deterministic Vietnamese holiday catalog (API §9.4) and assistant
 * event drafts (API §15.13). Holiday dates come only from the catalog in code,
 * never from an LLM.
 */

export const HOLIDAY_CATALOG_MIN_YEAR = 2000;
export const HOLIDAY_CATALOG_MAX_YEAR = 2100;
export const HOLIDAY_IMPORT_MAX_KEYS = 25;
/** Default reminder lead time for imported holidays: 1 day. */
export const HOLIDAY_DEFAULT_REMINDER_MINUTES = 1440;

export const HOLIDAY_KINDS = ['PUBLIC_HOLIDAY', 'TRADITIONAL_OBSERVANCE'] as const;
export type HolidayKind = (typeof HOLIDAY_KINDS)[number];

export const HOLIDAY_CALENDAR_BASES = ['SOLAR', 'LUNAR'] as const;
export type HolidayCalendarBasis = (typeof HOLIDAY_CALENDAR_BASES)[number];

export interface HolidayLunarDateDto {
  day: number;
  month: number;
  isLeapMonth: boolean;
}

export interface HolidayDto {
  /** Stable `vn-<slug>-<year>` identifier, e.g. `vn-tet-nguyen-dan-2027`. */
  key: string;
  year: number;
  name: string;
  description: string;
  kind: HolidayKind;
  calendarBasis: HolidayCalendarBasis;
  lunarDate: HolidayLunarDateDto | null;
  /** Local calendar dates `YYYY-MM-DD`, inclusive. */
  startDate: string;
  endDate: string;
  allDay: true;
  isOfficialDayOff: boolean;
  /** True when the caller has an active (non-deleted) event with this `holidayKey`. */
  alreadyAdded: boolean;
  eventId: string | null;
  catalogVersion: string;
}

/**
 * `year` is only type-checked here: an out-of-range year is a
 * `422 HOLIDAY_KEY_INVALID` from the service, not a `VALIDATION_ERROR`.
 */
export const holidayCatalogQuerySchema = z.object({
  year: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().optional(),
  ),
});
export type HolidayCatalogQuery = z.infer<typeof holidayCatalogQuerySchema>;

export interface HolidayCatalogResponse {
  year: number;
  catalogVersion: string;
  data: HolidayDto[];
}

const holidayKeySchema = z.string().trim().min(1).max(80);

export const holidayImportSchema = z.union([
  z.object({
    keys: z
      .array(holidayKeySchema)
      .min(1)
      .max(HOLIDAY_IMPORT_MAX_KEYS)
      .refine((keys) => new Set(keys).size === keys.length, 'Holiday keys must be distinct'),
    reminderMinutesBefore: eventReminderMinutesSchema.optional(),
  }),
  z.object({
    year: z.number().int(),
    all: z.literal(true),
    reminderMinutesBefore: eventReminderMinutesSchema.optional(),
  }),
]);
export type HolidayImportInput = z.infer<typeof holidayImportSchema>;

export interface HolidayImportSkippedDto {
  key: string;
  reason: 'ALREADY_ADDED';
  eventId: string;
}

export interface HolidayImportResponse {
  created: EventSummaryDto[];
  skipped: HolidayImportSkippedDto[];
  reminderMinutesBefore: number | null;
}

// --- Assistant event drafts (D20) -------------------------------------------

export const AGENT_EVENT_DRAFT_STATUSES = AGENT_CAPTURE_STATUSES;
export type AgentEventDraftStatus = (typeof AGENT_EVENT_DRAFT_STATUSES)[number];

export const AGENT_EVENT_DRAFT_WARNINGS = [
  'YEAR_INFERRED',
  'DATE_UNRESOLVED',
  'DURATION_ASSUMED',
  'REMINDER_DEFAULTED',
  'HOLIDAY_DATE_UNRESOLVED',
  'LOW_CONFIDENCE',
  'TRUNCATED',
] as const;
export type AgentEventDraftWarning = (typeof AGENT_EVENT_DRAFT_WARNINGS)[number];

export const createEventDraftSchema = z.object({
  text: z.string().trim().min(1).max(AGENT_MAX_INPUT_CHARS),
});
export type CreateEventDraftInput = z.infer<typeof createEventDraftSchema>;

/** Partial edit of a PENDING draft; `holidayKey`/`holiday` are never editable. */
export const updateEventDraftSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).nullable().optional(),
  location: z.string().trim().max(120).nullable().optional(),
  category: eventCategorySchema.optional(),
  startAt: isoTimestampSchema.nullable().optional(),
  endAt: isoTimestampSchema.nullable().optional(),
  allDay: z.boolean().optional(),
  reminderMinutesBefore: eventReminderMinutesSchema.optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export type UpdateEventDraftInput = z.infer<typeof updateEventDraftSchema>;

export const eventDraftListQuerySchema = z.object({
  ...paginationQueryShape,
  status: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(AGENT_EVENT_DRAFT_STATUSES).optional(),
  ),
});
export type EventDraftListQuery = z.infer<typeof eventDraftListQuerySchema>;

export interface AgentEventDraftHolidayDto {
  key: string;
  name: string;
  year: number;
  startDate: string;
  endDate: string;
}

export interface AgentEventDraftDto {
  id: string;
  status: AgentEventDraftStatus;
  /** The original request text. */
  text: string;
  provider: string;
  fallbackUsed: boolean;
  model: string | null;
  /** Empty string when the parser could not extract a title (`needsReview`). */
  title: string;
  description: string | null;
  location: string | null;
  category: EventCategory;
  startAt: string | null;
  endAt: string | null;
  allDay: boolean;
  reminderMinutesBefore: number | null;
  notes: string | null;
  holidayKey: string | null;
  holiday: AgentEventDraftHolidayDto | null;
  warnings: AgentEventDraftWarning[];
  needsReview: boolean;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  confirmedAt: string | null;
  discardedAt: string | null;
  createdEventId: string | null;
}

export type AgentEventDraftListResponse = PaginatedResponse<AgentEventDraftDto>;

export interface ConfirmEventDraftResponse {
  draft: AgentEventDraftDto;
  event: EventDetailDto;
}
