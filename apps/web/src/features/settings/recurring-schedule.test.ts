import { describe, expect, it } from 'vitest';
import type { RecurringFrequency } from '@finmate/contracts';
import { upcomingOccurrences } from './recurring-schedule';

const rule = (
  startDate: string,
  frequency: RecurringFrequency,
  interval = 1,
  endDate: string | null = null,
) => ({ startDate, frequency, interval, endDate });

describe('upcomingOccurrences (mirrors apps/api/src/domain/dates/recurring.ts)', () => {
  it.each([
    [
      'clamps short months to the last day without drifting',
      rule('2027-01-31', 'MONTHLY'),
      '2026-12-23',
      ['2027-01-31', '2027-02-28', '2027-03-31'],
    ],
    [
      'keeps the anchor day across a 3-month interval',
      rule('2026-11-30', 'MONTHLY', 3),
      '2026-11-30',
      ['2026-11-30', '2027-02-28', '2027-05-30'],
    ],
    [
      'steps every 2 weeks',
      rule('2026-12-23', 'WEEKLY', 2),
      '2026-12-23',
      ['2026-12-23', '2027-01-06', '2027-01-20'],
    ],
    [
      'starts at the first date on or after `fromDate`',
      rule('2026-12-01', 'DAILY', 3),
      '2026-12-23',
      ['2026-12-25', '2026-12-28', '2026-12-31'],
    ],
    [
      'continues from a stored next date',
      rule('2026-01-05', 'MONTHLY'),
      '2027-01-05',
      ['2027-01-05', '2027-02-05', '2027-03-05'],
    ],
    [
      'moves a 29 February anchor to 28 February in common years',
      rule('2028-02-29', 'YEARLY'),
      '2028-01-01',
      ['2028-02-29', '2029-02-28', '2030-02-28'],
    ],
    [
      'stops after the end date',
      rule('2026-12-23', 'MONTHLY', 1, '2027-01-31'),
      '2026-12-23',
      ['2026-12-23', '2027-01-23'],
    ],
    [
      'returns nothing once the next date is past the end date',
      rule('2026-01-05', 'MONTHLY', 1, '2026-12-31'),
      '2027-01-05',
      [],
    ],
  ])('%s', (_name, schedule, fromDate, expected) => {
    expect(upcomingOccurrences(schedule, fromDate)).toEqual(expected);
  });
});
