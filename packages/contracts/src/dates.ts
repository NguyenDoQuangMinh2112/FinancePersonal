import { z } from 'zod';

export const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
export const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Number of calendar days in a 1-based month; returns 0 for an out-of-range month. */
export function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) return 0;
  if (month === 2 && isLeapYear(year)) return 29;
  return DAYS_IN_MONTH[month - 1] ?? 0;
}

/** Validates a real calendar date in `YYYY-MM-DD` form without using time zones. */
export function isValidDateOnly(value: string): boolean {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonth(year, month);
}

/** Validates a calendar month in `YYYY-MM` form (months 01-12). */
export function isValidMonth(value: string): boolean {
  return MONTH_PATTERN.test(value);
}

/** A calendar date without time zone, e.g. "2026-12-18". */
export const dateOnlySchema = z
  .string()
  .regex(DATE_ONLY_PATTERN, 'Expected a date in YYYY-MM-DD format')
  .refine(isValidDateOnly, 'Expected a valid calendar date');

/** A profile birth date must give an age within these bounds, in whole years. */
export const BIRTH_DATE_MIN_AGE = 13;
export const BIRTH_DATE_MAX_AGE = 120;

/** Moves a valid `YYYY-MM-DD` by whole years; Feb 29 lands on Feb 28 in a common year. */
function shiftYears(dateOnly: string, years: number): string {
  const year = Number(dateOnly.slice(0, 4)) + years;
  const month = Number(dateOnly.slice(5, 7));
  const day = Math.min(Number(dateOnly.slice(8, 10)), daysInMonth(year, month));
  return `${String(year).padStart(4, '0')}-${dateOnly.slice(5, 7)}-${String(day).padStart(2, '0')}`;
}

/** Inclusive birth-date range for an age of BIRTH_DATE_MIN_AGE–BIRTH_DATE_MAX_AGE on `today`. */
export function birthDateBounds(today: string): { min: string; max: string } {
  return {
    min: shiftYears(today, -BIRTH_DATE_MAX_AGE),
    max: shiftYears(today, -BIRTH_DATE_MIN_AGE),
  };
}

/** The birthday of `birthDate` in `year`; a Feb 29 birthday falls on Feb 28 in common years. */
export function birthdayInYear(birthDate: string, year: number): string {
  return shiftYears(birthDate, year - Number(birthDate.slice(0, 4)));
}

/**
 * Profile birth date: a real `YYYY-MM-DD` for an age of 13–120. "Today" is the latest date on
 * Earth (UTC+14), so the server never rejects a date the user's own calendar accepts.
 */
export const birthDateSchema = dateOnlySchema.refine((value) => {
  const latestToday = new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);
  const { min, max } = birthDateBounds(latestToday);
  return value >= min && value <= max;
}, `Expected a past birth date for an age of ${BIRTH_DATE_MIN_AGE}-${BIRTH_DATE_MAX_AGE} years`);

/** A calendar month, e.g. "2026-12". */
export const monthSchema = z.string().regex(MONTH_PATTERN, 'Expected a month in YYYY-MM format');

export type DateOnly = z.infer<typeof dateOnlySchema>;
export type Month = z.infer<typeof monthSchema>;
