import { DEFAULT_TIMEZONE, isValidDateOnly } from '@finmate/contracts';

/** Date/timezone helpers evaluated in the user's IANA timezone. */

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function partsInTimeZone(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((part) => part.type === type)?.value ?? '0';
    return Number(found);
  };
  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: lookup('hour'),
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

function offsetMs(date: Date, timeZone: string): number {
  const p = partsInTimeZone(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - date.getTime();
}

/** Converts a wall-clock date/time in `timeZone` to the corresponding UTC instant. */
export function zonedToUtc(
  parts: {
    year: number;
    month: number;
    day: number;
    hour?: number;
    minute?: number;
    second?: number;
  },
  timeZone = DEFAULT_TIMEZONE,
): Date {
  const guess = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour ?? 0,
    parts.minute ?? 0,
    parts.second ?? 0,
  );
  const firstOffset = offsetMs(new Date(guess), timeZone);
  let result = guess - firstOffset;
  const secondOffset = offsetMs(new Date(result), timeZone);
  if (secondOffset !== firstOffset) {
    result = guess - secondOffset;
  }
  return new Date(result);
}

/** Today's local `YYYY-MM-DD` date in the user's timezone. */
export function todayInTimeZone(timeZone = DEFAULT_TIMEZONE, now = new Date()): string {
  const p = partsInTimeZone(now, timeZone);
  return `${p.year.toString().padStart(4, '0')}-${p.month.toString().padStart(2, '0')}-${p.day
    .toString()
    .padStart(2, '0')}`;
}

/** Local `YYYY-MM-DD` for an instant in the user's timezone. */
export function localDateOf(instant: Date, timeZone = DEFAULT_TIMEZONE): string {
  return todayInTimeZone(timeZone, instant);
}

/** Half-open `[from, to)` UTC bounds of a local calendar month. */
export function monthBoundsInTimeZone(
  timeZone: string,
  year: number,
  month: number,
): { from: Date; to: Date } {
  const from = zonedToUtc({ year, month, day: 1 }, timeZone);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const to = zonedToUtc({ year: nextYear, month: nextMonth, day: 1 }, timeZone);
  return { from, to };
}

/** Half-open `[from, to)` UTC bounds of the current local month. */
export function currentMonthBoundsInTimeZone(
  timeZone: string,
  now = new Date(),
): { year: number; month: number; from: Date; to: Date } {
  const today = todayInTimeZone(timeZone, now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return { year, month, ...monthBoundsInTimeZone(timeZone, year, month) };
}

/** Parses `YYYY-MM-DD` to the UTC-midnight Date Prisma uses for `DATE` columns. */
export function dateOnlyToUtc(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/** Formats a `DATE` column value as `YYYY-MM-DD`. */
export function formatDateOnly(value: Date | null | undefined): string | null {
  if (!value) return null;
  const year = value.getUTCFullYear().toString().padStart(4, '0');
  const month = (value.getUTCMonth() + 1).toString().padStart(2, '0');
  const day = value.getUTCDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Validates that a date is not more than one year after today's local date. */
export function isWithinOneYearFuture(
  dateOnly: string,
  timeZone: string,
  now = new Date(),
): boolean {
  if (!isValidDateOnly(dateOnly)) return false;
  const today = todayInTimeZone(timeZone, now);
  const max = new Date(`${today}T00:00:00.000Z`);
  max.setUTCFullYear(max.getUTCFullYear() + 1);
  const maxDate = `${max.getUTCFullYear().toString().padStart(4, '0')}-${(max.getUTCMonth() + 1)
    .toString()
    .padStart(2, '0')}-${max.getUTCDate().toString().padStart(2, '0')}`;
  return dateOnly <= maxDate;
}

/** Adds a number of local calendar days to a `YYYY-MM-DD` date. */
export function addDaysToDateOnly(dateOnly: string, days: number): string {
  const date = new Date(`${dateOnly}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear().toString().padStart(4, '0')}-${(date.getUTCMonth() + 1)
    .toString()
    .padStart(2, '0')}-${date.getUTCDate().toString().padStart(2, '0')}`;
}

export function monthDateBounds(year: number, month: number): { from: Date; to: Date } {
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 1));
  return { from, to };
}

/** Local 24-hour `HH:mm` for an instant in the user's timezone. */
export function localTimeOf(instant: Date, timeZone = DEFAULT_TIMEZONE): string {
  const p = partsInTimeZone(instant, timeZone);
  return `${p.hour.toString().padStart(2, '0')}:${p.minute.toString().padStart(2, '0')}`;
}

/** True when local time falls inside `[start, end)`, wrapping past midnight when start > end. */
export function isInQuietHours(localTime: string, start: string, end: string): boolean {
  if (start === end) return false;
  if (start < end) return localTime >= start && localTime < end;
  return localTime >= start || localTime < end;
}
