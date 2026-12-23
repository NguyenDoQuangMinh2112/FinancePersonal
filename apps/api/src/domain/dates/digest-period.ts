/**
 * Pure local-calendar math for Milo Email Digest periods. Dates are local
 * `YYYY-MM-DD` strings in the user's timezone; no Nest/Prisma imports.
 */

export type DigestFrequency = 'MONTHLY' | 'WEEKLY';

export interface DigestPeriod {
  frequency: DigestFrequency;
  /** `YYYY-MM` (monthly) or ISO-8601 `YYYY-Www` (weekly). */
  periodKey: string;
  /** Inclusive local dates covered by the report. */
  from: string;
  to: string;
  /** Local date the digest for this period falls due (1st of next month / the following Monday). */
  dueDate: string;
}

const DAY_MS = 86_400_000;

function toUtcMs(date: string): number {
  return Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
}

function addDays(date: string, days: number): string {
  return new Date(toUtcMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Monday … 6 = Sunday. */
function isoWeekday(date: string): number {
  return (new Date(toUtcMs(date)).getUTCDay() + 6) % 7;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO-8601 week key (e.g. `2026-W53`) of the week containing `date`. */
export function isoWeekKey(date: string): string {
  const thursday = addDays(date, 3 - isoWeekday(date));
  const year = Number(thursday.slice(0, 4));
  const week = Math.floor((toUtcMs(thursday) - Date.UTC(year, 0, 1)) / DAY_MS / 7) + 1;
  return `${year}-W${pad2(week)}`;
}

function monthPeriod(year: number, month: number): DigestPeriod {
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${pad2(month + 1)}-01`;
  return {
    frequency: 'MONTHLY',
    periodKey: `${year}-${pad2(month)}`,
    from: `${year}-${pad2(month)}-01`,
    to: addDays(next, -1),
    dueDate: next,
  };
}

function weekPeriod(monday: string): DigestPeriod {
  return {
    frequency: 'WEEKLY',
    periodKey: isoWeekKey(monday),
    from: monday,
    to: addDays(monday, 6),
    dueDate: addDays(monday, 7),
  };
}

/** The last fully elapsed period as of local `today`; its digest is due from `dueDate` (≤ today). */
export function lastCompleteDigestPeriod(frequency: DigestFrequency, today: string): DigestPeriod {
  if (frequency === 'WEEKLY') return weekPeriod(addDays(today, -isoWeekday(today) - 7));
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return month === 1 ? monthPeriod(year - 1, 12) : monthPeriod(year, month - 1);
}

/** The period right after `period`; its `dueDate` is the next digest date. */
export function followingDigestPeriod(period: DigestPeriod): DigestPeriod {
  if (period.frequency === 'WEEKLY') return weekPeriod(period.dueDate);
  return monthPeriod(Number(period.dueDate.slice(0, 4)), Number(period.dueDate.slice(5, 7)));
}

/** Rebuilds a period from its key; null when the key is malformed (incl. W53 in a 52-week year). */
export function digestPeriodFromKey(
  frequency: DigestFrequency,
  periodKey: string,
): DigestPeriod | null {
  if (frequency === 'MONTHLY') {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(periodKey);
    return match ? monthPeriod(Number(match[1]), Number(match[2])) : null;
  }
  const match = /^(\d{4})-W(0[1-9]|[1-4]\d|5[0-3])$/.exec(periodKey);
  if (!match) return null;
  const jan4 = `${match[1]}-01-04`;
  const week1Monday = addDays(jan4, -isoWeekday(jan4));
  const period = weekPeriod(addDays(week1Monday, (Number(match[2]) - 1) * 7));
  return period.periodKey === periodKey ? period : null;
}
