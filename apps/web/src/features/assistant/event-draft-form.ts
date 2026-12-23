import type { AgentEventDraftDto, UpdateEventDraftInput } from '@finmate/contracts';
import { localDateKeyInTimeZone, zonedLocalToIso } from '@/features/calendar/calendar-api';
import {
  addDays,
  formatDateRangeVi,
  formatDateVi,
  isValidDateKey,
  isValidTime,
} from '@/features/calendar/date-utils';
import { reminderToValue, valueToReminder } from '@/features/calendar/holidays-api';
import type { EventCategory } from '@/features/calendar/types';

export const DRAFT_TEXTAREA_CLASS =
  'w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)] disabled:bg-surface-subtle';

/** Editable copy of an event draft in local wall-clock terms (all-day end date is inclusive). */
export interface DraftFormValues {
  title: string;
  category: EventCategory;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  reminder: string;
  notes: string;
}

export type DraftFormErrors = Partial<Record<keyof DraftFormValues, string>>;

function localTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

export function draftToForm(draft: AgentEventDraftDto, timeZone: string): DraftFormValues {
  const startDate = draft.startAt ? localDateKeyInTimeZone(draft.startAt, timeZone) : '';
  const endDay = draft.endAt ? localDateKeyInTimeZone(draft.endAt, timeZone) : '';
  return {
    title: draft.title,
    category: draft.category,
    allDay: draft.allDay,
    startDate,
    startTime: draft.startAt && !draft.allDay ? localTime(draft.startAt, timeZone) : '',
    // All-day `endAt` is the exclusive next local midnight.
    endDate: endDay && draft.allDay ? addDays(endDay, -1) : endDay,
    endTime: draft.endAt && !draft.allDay ? localTime(draft.endAt, timeZone) : '',
    location: draft.location ?? '',
    reminder: reminderToValue(draft.reminderMinutesBefore),
    notes: draft.notes ?? '',
  };
}

/** UTC instants for the form's local range, or null while a date/time is missing. */
export function formRange(
  values: DraftFormValues,
  timeZone: string,
): { startAt: string; endAt: string } | null {
  if (!isValidDateKey(values.startDate) || !isValidDateKey(values.endDate)) return null;
  if (values.allDay) {
    return {
      startAt: zonedLocalToIso(values.startDate, '00:00', timeZone),
      endAt: zonedLocalToIso(addDays(values.endDate, 1), '00:00', timeZone),
    };
  }
  if (!isValidTime(values.startTime) || !isValidTime(values.endTime)) return null;
  return {
    startAt: zonedLocalToIso(values.startDate, values.startTime, timeZone),
    endAt: zonedLocalToIso(values.endDate, values.endTime, timeZone),
  };
}

/** Field messages from docs/DESIGN_SYSTEM.md §9.14; empty when the draft can be confirmed. */
export function validateDraftForm(values: DraftFormValues, timeZone: string): DraftFormErrors {
  const errors: DraftFormErrors = {};
  if (!values.title.trim()) errors.title = 'Nhập tiêu đề sự kiện';
  if (!isValidDateKey(values.startDate)) errors.startDate = 'Chọn ngày bắt đầu';
  if (!isValidDateKey(values.endDate)) errors.endDate = 'Chọn ngày kết thúc';
  if (!values.allDay && !isValidTime(values.startTime)) errors.startTime = 'Chọn giờ bắt đầu';
  if (!values.allDay && !isValidTime(values.endTime)) errors.endTime = 'Chọn giờ kết thúc';
  const range = formRange(values, timeZone);
  if (range && Date.parse(range.endAt) <= Date.parse(range.startAt)) {
    errors.endDate = 'Thời gian kết thúc phải sau thời gian bắt đầu';
  }
  return errors;
}

/** Only the fields the user changed, so an untouched catalog date is never rewritten. */
export function formToPatch(
  initial: DraftFormValues,
  values: DraftFormValues,
  timeZone: string,
): UpdateEventDraftInput {
  const patch: UpdateEventDraftInput = {};
  if (values.title.trim() !== initial.title.trim()) patch.title = values.title.trim();
  if (values.category !== initial.category) patch.category = values.category;
  if (values.location.trim() !== initial.location.trim()) {
    patch.location = values.location.trim() || null;
  }
  if (values.notes !== initial.notes) patch.notes = values.notes.trim() ? values.notes : null;
  if (values.reminder !== initial.reminder) {
    patch.reminderMinutesBefore = valueToReminder(values.reminder);
  }
  const timeFields = ['allDay', 'startDate', 'startTime', 'endDate', 'endTime'] as const;
  const range = formRange(values, timeZone);
  if (range && timeFields.some((field) => values[field] !== initial[field])) {
    patch.allDay = values.allDay;
    patch.startAt = range.startAt;
    patch.endAt = range.endAt;
  }
  return patch;
}

/** Short local "when" text for read-only summaries and history rows. */
export function describeDraftWhen(draft: AgentEventDraftDto, timeZone: string): string {
  const values = draftToForm(draft, timeZone);
  if (!isValidDateKey(values.startDate)) return 'Chưa có ngày';
  if (values.allDay) return formatDateRangeVi(values.startDate, values.endDate || values.startDate);
  return `${formatDateVi(values.startDate)} · ${values.startTime}`;
}
