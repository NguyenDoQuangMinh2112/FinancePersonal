import { daysInMonth, type RecurringFrequency } from '@finmate/contracts';
import { addDays, daysBetween, formatDateKey } from '@/features/calendar/date-utils';

/**
 * Recurring schedule math mirrored from apps/api/src/domain/dates/recurring.ts
 * (`occurrenceDateAt`, `firstOccurrenceOnOrAfter`), so the rule form previews exactly the dates
 * the server's recurring scheduler will generate. Change both together.
 */

interface Schedule {
  startDate: string;
  frequency: RecurringFrequency;
  interval: number;
  /** Empty or null = no end date. */
  endDate: string | null;
}

function dateParts(dateOnly: string) {
  return {
    year: Number(dateOnly.slice(0, 4)),
    month: Number(dateOnly.slice(5, 7)),
    day: Number(dateOnly.slice(8, 10)),
  };
}

/** Zero-based occurrence; always derived from the anchor so Jan 31 → Feb 28 → Mar 31. */
function occurrenceDateAt({ startDate, frequency, interval }: Schedule, index: number): string {
  if (index <= 0) return startDate;
  const step = Math.max(1, interval);
  switch (frequency) {
    case 'DAILY':
      return addDays(startDate, step * index);
    case 'WEEKLY':
      return addDays(startDate, 7 * step * index);
    case 'MONTHLY': {
      const anchor = dateParts(startDate);
      const totalMonths = anchor.year * 12 + (anchor.month - 1) + step * index;
      const year = Math.floor(totalMonths / 12);
      const month = (((totalMonths % 12) + 12) % 12) + 1;
      return formatDateKey(year, month, Math.min(anchor.day, daysInMonth(year, month)));
    }
    case 'YEARLY': {
      const anchor = dateParts(startDate);
      const year = anchor.year + step * index;
      return formatDateKey(
        year,
        anchor.month,
        Math.min(anchor.day, daysInMonth(year, anchor.month)),
      );
    }
  }
}

function firstIndexOnOrAfter(schedule: Schedule, targetDate: string): number {
  const { startDate, frequency, interval } = schedule;
  if (targetDate <= startDate) return 0;
  const step = Math.max(1, interval);
  const start = dateParts(startDate);
  const target = dateParts(targetDate);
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
  while (index > 0 && occurrenceDateAt(schedule, index - 1) >= targetDate) index -= 1;
  while (occurrenceDateAt(schedule, index) < targetDate) index += 1;
  return index;
}

/** Up to `count` scheduled dates on or after `fromDate`, none past the end date. */
export function upcomingOccurrences(schedule: Schedule, fromDate: string, count = 3): string[] {
  const dates: string[] = [];
  for (let index = firstIndexOnOrAfter(schedule, fromDate); dates.length < count; index += 1) {
    const date = occurrenceDateAt(schedule, index);
    if (schedule.endDate && date > schedule.endDate) break;
    dates.push(date);
  }
  return dates;
}
