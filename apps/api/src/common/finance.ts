/** Shared calendar and money math helpers for goals, reports, forecast and recurring rules. */

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

export function parseDateParts(dateOnly: string): DateParts {
  return {
    year: Number(dateOnly.slice(0, 4)),
    month: Number(dateOnly.slice(5, 7)),
    day: Number(dateOnly.slice(8, 10)),
  };
}

export function formatDateParts(parts: DateParts): string {
  return `${parts.year.toString().padStart(4, '0')}-${parts.month
    .toString()
    .padStart(2, '0')}-${parts.day.toString().padStart(2, '0')}`;
}

/** Inclusive calendar months touched by `[startDate, endDate]` (Jan–Mar = 3). */
export function monthsInclusive(startDate: string, endDate: string): number {
  const start = parseDateParts(startDate);
  const end = parseDateParts(endDate);
  return (end.year - start.year) * 12 + (end.month - start.month) + 1;
}

/** Integer division rounded HALF_UP (away from zero on exact halves). */
export function roundHalfUpDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) return 0n;
  const negative = numerator < 0n !== denominator < 0n;
  const num = numerator < 0n ? -numerator : numerator;
  const den = denominator < 0n ? -denominator : denominator;
  const quotient = (num * 2n + den) / (den * 2n);
  return negative ? -quotient : quotient;
}

/** Ceiling division for a non-negative numerator and positive denominator. */
export function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) return 0n;
  if (numerator <= 0n) return 0n;
  return (numerator + denominator - 1n) / denominator;
}

/** Ceils a non-negative VND amount (in cents) up to a whole VND (multiple of 100 cents). */
export function ceilToWholeVnd(cents: bigint): bigint {
  if (cents <= 0n) return 0n;
  return ((cents + 99n) / 100n) * 100n;
}

export function monthKeyOf(year: number, month: number): string {
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}`;
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  return { year: Number(monthKey.slice(0, 4)), month: Number(monthKey.slice(5, 7)) };
}

export function addMonthsToMonthKey(monthKey: string, delta: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const index = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (((index % 12) + 12) % 12) + 1;
  return monthKeyOf(nextYear, nextMonth);
}

export function monthKeyOfDate(dateOnly: string): string {
  return dateOnly.slice(0, 7);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function clampDayToMonth(year: number, month: number, day: number): number {
  return Math.min(day, daysInMonth(year, month));
}

/**
 * Adds calendar months to a date-only string while anchoring on the original
 * day-of-month (Jan 31 + 1 month → Feb 28, + 2 months → Mar 31).
 */
export function addMonthsClamped(dateOnly: string, months: number): string {
  const { year, month, day } = parseDateParts(dateOnly);
  const index = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (((index % 12) + 12) % 12) + 1;
  return formatDateParts({
    year: nextYear,
    month: nextMonth,
    day: clampDayToMonth(nextYear, nextMonth, day),
  });
}

/** UTC `[Jan 1, next Jan 1)` bounds for a calendar year. */
export function yearDateBounds(year: number): { from: Date; to: Date } {
  return {
    from: new Date(Date.UTC(year, 0, 1)),
    to: new Date(Date.UTC(year + 1, 0, 1)),
  };
}

/** UTC date-only bounds for an inclusive `[fromDate, toDate]` range. */
export function inclusiveDateBounds(fromDate: string, toDate: string): { from: Date; to: Date } {
  return {
    from: new Date(`${fromDate}T00:00:00.000Z`),
    to: new Date(`${toDate}T23:59:59.999Z`),
  };
}
