import { describe, expect, it } from 'vitest';
import {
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
