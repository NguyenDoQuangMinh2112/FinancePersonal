import { DATE_LOCALE, tr } from '@/lib/i18n';
import type { CalendarEvent, EventScheduleItem } from './types';

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

const WEEKDAY_SHORT = [tr('T2'), tr('T3'), tr('T4'), tr('T5'), tr('T6'), tr('T7'), tr('CN')];

/** Strict `YYYY-MM-DD` parser; returns null for impossible dates. */
export function parseDateKey(key: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateKey(key: string): boolean {
  return parseDateKey(key) !== null;
}

export function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function dateKeyFromUtc(date: Date): string {
  return formatDateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Local calendar date as `YYYY-MM-DD`. */
export function todayDateKey(date: Date = new Date()): string {
  return formatDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function toUtcDate(key: string): Date | null {
  const parts = parseDateKey(key);
  if (!parts) return null;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
}

/** Whole days from `fromKey` to `toKey`; negative when `toKey` is earlier. */
export function daysBetween(fromKey: string, toKey: string): number {
  const from = toUtcDate(fromKey);
  const to = toUtcDate(toKey);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function addDays(key: string, days: number): string {
  const date = toUtcDate(key);
  if (!date) return key;
  date.setUTCDate(date.getUTCDate() + days);
  return dateKeyFromUtc(date);
}

/** Monday-based start of the week containing `key`. */
export function startOfWeek(key: string): string {
  const date = toUtcDate(key);
  if (!date) return key;
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday);
  return dateKeyFromUtc(date);
}

/** Monday-based weekday index 0..6. */
export function weekdayIndex(key: string): number {
  const date = toUtcDate(key);
  if (!date) return 0;
  return (date.getUTCDay() + 6) % 7;
}

/** Month grid padded to full weeks (42 days in most months) starting Monday. */
export function buildMonthGrid(year: number, month: number): string[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const gridStart = new Date(first);
  const offset = (first.getUTCDay() + 6) % 7;
  gridStart.setUTCDate(gridStart.getUTCDate() - offset);
  const totalCells = Math.ceil((offset + new Date(Date.UTC(year, month, 0)).getUTCDate()) / 7) * 7;
  const weeks: string[][] = [];
  for (let index = 0; index < totalCells; index += 7) {
    const week: string[] = [];
    for (let day = 0; day < 7; day += 1) {
      const cell = new Date(gridStart);
      cell.setUTCDate(cell.getUTCDate() + index + day);
      week.push(dateKeyFromUtc(cell));
    }
    weeks.push(week);
  }
  return weeks;
}

export function buildWeekDays(focusDate: string): string[] {
  const start = startOfWeek(focusDate);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function monthKeyFromDate(dateKey: string): string {
  return dateKey.slice(0, 7);
}

export function parseMonthKey(value: string | null): { year: number; month: number } | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return { year, month };
}

export function shiftMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const shifted = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1 };
}

export function isSameMonth(dateKey: string, year: number, month: number): boolean {
  const parts = parseDateKey(dateKey);
  return Boolean(parts && parts.year === year && parts.month === month);
}

export function formatDateVi(key: string): string {
  const parts = parseDateKey(key);
  if (!parts) return key;
  return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}`;
}

export function formatDayMonthVi(key: string): string {
  const parts = parseDateKey(key);
  if (!parts) return key;
  return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}`;
}

/** `20/03 – 22/03/2027` or a single `20/03/2027`. */
export function formatDateRangeVi(startKey: string, endKey: string): string {
  if (startKey === endKey) return formatDateVi(startKey);
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  if (!start || !end) return `${startKey} – ${endKey}`;
  if (start.year === end.year) {
    return `${formatDayMonthVi(startKey)} – ${formatDateVi(endKey)}`;
  }
  return `${formatDateVi(startKey)} – ${formatDateVi(endKey)}`;
}

export function formatMonthTitle(year: number, month: number): string {
  return tr('Tháng {0} năm {1}', month, year);
}

export function formatWeekTitle(days: string[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return '';
  return formatDateRangeVi(first, last);
}

export function weekdayShortVi(key: string): string {
  return WEEKDAY_SHORT[weekdayIndex(key)] ?? tr('T2');
}

export function formatLongDayVi(key: string): string {
  const parts = parseDateKey(key);
  if (!parts) return key;
  const date = toUtcDate(key);
  const weekday = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'long', timeZone: 'UTC' }).format(
    date as Date,
  );
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return tr('{0}, {1} tháng {2} năm {3}', capitalized, parts.day, parts.month, parts.year);
}

/** True when `dateKey` falls inside the inclusive event range. */
export function eventOccursOn(event: CalendarEvent, dateKey: string): boolean {
  return dateKey >= event.startDate && dateKey <= event.endDate;
}

export function eventsOnDate(events: CalendarEvent[], dateKey: string): CalendarEvent[] {
  return events
    .filter((event) => eventOccursOn(event, dateKey))
    .slice()
    .sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return a.startTime.localeCompare(b.startTime) || a.title.localeCompare(b.title);
    });
}

export function formatEventTime(event: CalendarEvent): string {
  if (event.allDay) return tr('Cả ngày');
  return `${event.startTime} – ${event.endTime}`;
}

export function formatEventWhen(event: CalendarEvent): string {
  if (event.allDay) {
    return tr('{0} · Cả ngày', formatDateRangeVi(event.startDate, event.endDate));
  }
  if (event.startDate === event.endDate) {
    return `${formatDateVi(event.startDate)} · ${event.startTime} – ${event.endTime}`;
  }
  return `${formatDateVi(event.startDate)} ${event.startTime} – ${formatDateVi(event.endDate)} ${event.endTime}`;
}

export function eventDayCount(event: CalendarEvent): number {
  return Math.max(1, daysBetween(event.startDate, event.endDate) + 1);
}

export function formatDaysUntil(event: CalendarEvent, today: string): string {
  const days = daysBetween(today, event.startDate);
  if (days < 0) {
    return event.endDate < today ? tr('Đã kết thúc') : tr('Đang diễn ra');
  }
  if (days === 0) return tr('Bắt đầu hôm nay');
  return tr('Còn {0} ngày', days);
}

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** `2027-03-20T08:00` → `20/03/2027 · 08:00`. */
export function formatScheduleStart(value: string): string {
  const [datePart = '', timePart = ''] = value.split('T');
  const date = formatDateVi(datePart);
  return timePart ? `${date} · ${timePart}` : date;
}

export function formatScheduleRange(item: EventScheduleItem): string {
  const start = formatScheduleStart(item.start);
  if (!item.end) return start;
  const [startDate] = item.start.split('T');
  const [endDate, endTime = ''] = item.end.split('T');
  if (startDate === endDate && endTime) return `${start} – ${endTime}`;
  return `${start} – ${formatScheduleStart(item.end)}`;
}

/** Parses an event schedule key into UTC-agnostic sortable text. */
export function scheduleSortKey(item: EventScheduleItem): string {
  return item.start;
}
