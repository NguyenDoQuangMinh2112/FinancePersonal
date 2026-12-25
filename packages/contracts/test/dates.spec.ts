import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  birthDateBounds,
  birthDateSchema,
  birthdayInYear,
  dateOnlySchema,
  daysInMonth,
  isLeapYear,
  isValidDateOnly,
  isValidMonth,
  monthSchema,
} from '../src/dates';

describe('date helpers', () => {
  it('detects leap years', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);
  });

  it('computes days in month', () => {
    expect(daysInMonth(2026, 1)).toBe(31);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 13)).toBe(0);
    expect(daysInMonth(2026, 0)).toBe(0);
  });
});

describe('dateOnlySchema', () => {
  it.each(['2026-12-18', '2024-02-29', '2026-01-01', '2026-12-31'])(
    'accepts valid date %s',
    (value) => {
      expect(dateOnlySchema.parse(value)).toBe(value);
      expect(isValidDateOnly(value)).toBe(true);
    },
  );

  it.each([
    '2026-02-29',
    '2026-02-30',
    '2026-04-31',
    '2026-13-01',
    '2026-00-10',
    '2026-12-00',
    '2026-1-01',
    '2026-12-18T00:00:00Z',
    '2026/12/18',
    '0000-01-01',
    '',
  ])('rejects invalid date %j', (value) => {
    expect(dateOnlySchema.safeParse(value).success).toBe(false);
    expect(isValidDateOnly(value)).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(dateOnlySchema.safeParse(20261218).success).toBe(false);
  });
});

describe('birth dates', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('bounds an age of 13 to 120 years, clamping Feb 29 to Feb 28', () => {
    expect(birthDateBounds('2026-12-24')).toEqual({ min: '1906-12-24', max: '2013-12-24' });
    expect(birthDateBounds('2028-02-29')).toEqual({ min: '1908-02-29', max: '2015-02-28' });
  });

  it('places a birthday in any year, Feb 29 falling on Feb 28 in common years', () => {
    expect(birthdayInYear('1995-03-15', 2027)).toBe('2027-03-15');
    expect(birthdayInYear('2000-02-29', 2027)).toBe('2027-02-28');
    expect(birthdayInYear('2000-02-29', 2028)).toBe('2028-02-29');
  });

  it('accepts real past dates within the age range and rejects everything else', () => {
    // 2026-12-24 10:00 UTC; the schema reads "today" as the UTC+14 date, i.e. 2026-12-25.
    vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00.000Z') });
    for (const value of ['1995-03-15', '2000-02-29', '2013-12-25', '1906-12-25']) {
      expect(birthDateSchema.safeParse(value).success, value).toBe(true);
    }
    for (const value of [
      '2013-12-26', // younger than 13
      '2026-12-24', // today
      '2030-01-01', // future
      '1906-12-24', // older than 120
      '1800-01-01',
      '2001-02-29', // not a leap year
      '1995-13-01',
      '15/03/1995',
      '',
    ]) {
      expect(birthDateSchema.safeParse(value).success, value).toBe(false);
    }
  });
});

describe('monthSchema', () => {
  it.each(['2026-01', '2026-12', '1999-06'])('accepts valid month %s', (value) => {
    expect(monthSchema.parse(value)).toBe(value);
    expect(isValidMonth(value)).toBe(true);
  });

  it.each(['2026-00', '2026-13', '2026-1', '2026', '2026-12-01', '26-12', ''])(
    'rejects invalid month %j',
    (value) => {
      expect(monthSchema.safeParse(value).success).toBe(false);
      expect(isValidMonth(value)).toBe(false);
    },
  );
});
