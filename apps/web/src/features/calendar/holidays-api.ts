import type { QueryClient } from '@tanstack/react-query';
import type {
  HolidayCatalogResponse,
  HolidayImportInput,
  HolidayImportResponse,
} from '@finmate/contracts';
import { apiRequest } from '@/lib/api-client';
import { EVENT_REMINDER_LABELS } from './types';

/** D20 holiday catalog (`GET /calendar/holidays`) — deterministic, never AI-computed. */
export const holidayCatalogKey = (year: number) => ['calendar-holidays', year] as const;

export function fetchHolidayCatalog(year: number): Promise<HolidayCatalogResponse> {
  return apiRequest<HolidayCatalogResponse>('/calendar/holidays', { query: { year } });
}

export function importHolidays(body: HolidayImportInput): Promise<HolidayImportResponse> {
  return apiRequest<HolidayImportResponse>('/calendar/holidays/import', { method: 'POST', body });
}

/** Reminder lead options as API minutes, labelled like the manual event dialog. */
export const REMINDER_MINUTE_OPTIONS: ReadonlyArray<{ value: number | null; label: string }> = [
  { value: null, label: EVENT_REMINDER_LABELS.NONE },
  { value: 0, label: EVENT_REMINDER_LABELS.AT_START },
  { value: 15, label: EVENT_REMINDER_LABELS.MIN_15 },
  { value: 60, label: EVENT_REMINDER_LABELS.HOUR_1 },
  { value: 1440, label: EVENT_REMINDER_LABELS.DAY_1 },
  { value: 10080, label: EVENT_REMINDER_LABELS.WEEK_1 },
];

type ReminderMinutes = HolidayImportInput['reminderMinutesBefore'];

/** `<select>` value ⇄ reminder minutes (`''` = no reminder); values only come from the options above. */
export const reminderToValue = (minutes: number | null) =>
  minutes === null ? '' : String(minutes);
export const valueToReminder = (value: string) =>
  (value === '' ? null : Number(value)) as ReminderMinutes;

/** Holiday imports and confirmed event drafts add events: refresh every view that lists them. */
export async function invalidateEventViews(queryClient: QueryClient): Promise<void> {
  await Promise.all(
    [['calendar'], ['calendar-holidays'], ['upcoming-holidays'], ['dashboard']].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}
