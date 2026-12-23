import type { RecurringFrequency } from '@finmate/contracts';
import { addDaysToDateOnly } from '../../common/date';
import { daysInMonth, formatDateParts, parseDateParts } from '../../common/finance';

/**
 * Pure recurring schedule math (docs/SYSTEM_ARCHITECTURE.md §8.5).
 * Occurrences are always derived directly from the anchor date so shorter
 * months never shift later occurrences (Jan 31 → Feb 28 → Mar 31).
 */

const MS_PER_DAY = 86_400_000;

function dayNumber(dateOnly: string): number {
  return Math.floor(new Date(`${dateOnly}T00:00:00.000Z`).getTime() / MS_PER_DAY);
}

function daysBetween(fromDate: string, toDate: string): number {
  return dayNumber(toDate) - dayNumber(fromDate);
}

/** The k-th occurrence (zero-based) of a rule anchored at `startDate`. */
export function occurrenceDateAt(
  startDate: string,
  frequency: RecurringFrequency,
  interval: number,
  index: number,
): string {
  if (index <= 0) return startDate;
  const step = Math.max(1, interval);
  switch (frequency) {
    case 'DAILY':
      return addDaysToDateOnly(startDate, step * index);
    case 'WEEKLY':
      return addDaysToDateOnly(startDate, 7 * step * index);
    case 'MONTHLY': {
      const anchor = parseDateParts(startDate);
      const totalMonths = anchor.year * 12 + (anchor.month - 1) + step * index;
      const year = Math.floor(totalMonths / 12);
      const month = (((totalMonths % 12) + 12) % 12) + 1;
      const day = Math.min(anchor.day, daysInMonth(year, month));
      return formatDateParts({ year, month, day });
    }
    case 'YEARLY': {
      const anchor = parseDateParts(startDate);
      const year = anchor.year + step * index;
      const day = Math.min(anchor.day, daysInMonth(year, anchor.month));
      return formatDateParts({ year, month: anchor.month, day });
    }
  }
}

/** Returns the schedule index of `dateOnly`, or `null` when it is not an occurrence of the rule. */
export function occurrenceIndexFor(
  startDate: string,
  frequency: RecurringFrequency,
  interval: number,
  dateOnly: string,
): number | null {
  if (dateOnly < startDate) return null;
  const step = Math.max(1, interval);
  const start = parseDateParts(startDate);
  const target = parseDateParts(dateOnly);
  let index: number;

  switch (frequency) {
    case 'DAILY': {
      const diff = daysBetween(startDate, dateOnly);
      if (diff % step !== 0) return null;
      index = diff / step;
      break;
    }
    case 'WEEKLY': {
      const diff = daysBetween(startDate, dateOnly);
      const stride = 7 * step;
      if (diff % stride !== 0) return null;
      index = diff / stride;
      break;
    }
    case 'MONTHLY': {
      const diff = (target.year - start.year) * 12 + (target.month - start.month);
      if (diff < 0 || diff % step !== 0) return null;
      index = diff / step;
      break;
    }
    case 'YEARLY': {
      const diff = target.year - start.year;
      if (diff < 0 || diff % step !== 0) return null;
      index = diff / step;
      break;
    }
  }

  if (index < 0) return null;
  return occurrenceDateAt(startDate, frequency, interval, index) === dateOnly ? index : null;
}

/**
 * First scheduled occurrence on or after `targetDate`. Returns the date and its schedule index.
 */
export function firstOccurrenceOnOrAfter(
  startDate: string,
  frequency: RecurringFrequency,
  interval: number,
  targetDate: string,
): { date: string; index: number } {
  if (targetDate <= startDate) return { date: startDate, index: 0 };
  const step = Math.max(1, interval);
  const start = parseDateParts(startDate);
  const target = parseDateParts(targetDate);
  let estimate = 0;

  switch (frequency) {
    case 'DAILY':
      estimate = Math.ceil(daysBetween(startDate, targetDate) / step);
      break;
    case 'WEEKLY':
      estimate = Math.ceil(daysBetween(startDate, targetDate) / (7 * step));
      break;
    case 'MONTHLY': {
      const diff = (target.year - start.year) * 12 + (target.month - start.month);
      estimate = Math.max(0, Math.ceil(diff / step));
      break;
    }
    case 'YEARLY':
      estimate = Math.max(0, Math.ceil((target.year - start.year) / step));
      break;
  }

  let index = Math.max(0, estimate);
  while (index > 0 && occurrenceDateAt(startDate, frequency, interval, index - 1) >= targetDate) {
    index -= 1;
  }
  while (occurrenceDateAt(startDate, frequency, interval, index) < targetDate) {
    index += 1;
  }
  return { date: occurrenceDateAt(startDate, frequency, interval, index), index };
}
