import { describe, expect, it } from 'vitest';
import {
  digestPeriodFromKey,
  followingDigestPeriod,
  isoWeekKey,
  lastCompleteDigestPeriod,
} from './digest-period';

describe('digest periods', () => {
  it('reports the previous calendar month, due on the 1st', () => {
    expect(lastCompleteDigestPeriod('MONTHLY', '2026-12-23')).toEqual({
      frequency: 'MONTHLY',
      periodKey: '2026-11',
      from: '2026-11-01',
      to: '2026-11-30',
      dueDate: '2026-12-01',
    });
    // The 1st itself already belongs to the new window.
    expect(lastCompleteDigestPeriod('MONTHLY', '2026-12-01').periodKey).toBe('2026-11');
  });

  it('crosses the year boundary and handles leap February', () => {
    expect(lastCompleteDigestPeriod('MONTHLY', '2027-01-01')).toMatchObject({
      periodKey: '2026-12',
      to: '2026-12-31',
      dueDate: '2027-01-01',
    });
    expect(lastCompleteDigestPeriod('MONTHLY', '2028-03-10')).toMatchObject({
      periodKey: '2028-02',
      to: '2028-02-29',
    });
  });

  it('reports the previous ISO week Monday–Sunday, due the following Monday', () => {
    // 2026-12-23 is a Wednesday.
    expect(lastCompleteDigestPeriod('WEEKLY', '2026-12-23')).toEqual({
      frequency: 'WEEKLY',
      periodKey: '2026-W51',
      from: '2026-12-14',
      to: '2026-12-20',
      dueDate: '2026-12-21',
    });
    // Monday and Sunday edges of the same window.
    expect(lastCompleteDigestPeriod('WEEKLY', '2026-12-21').periodKey).toBe('2026-W51');
    expect(lastCompleteDigestPeriod('WEEKLY', '2026-12-27').periodKey).toBe('2026-W51');
  });

  it('handles ISO week 53 spanning the new year (2026 starts on a Thursday)', () => {
    const period = lastCompleteDigestPeriod('WEEKLY', '2027-01-05');
    expect(period).toEqual({
      frequency: 'WEEKLY',
      periodKey: '2026-W53',
      from: '2026-12-28',
      to: '2027-01-03',
      dueDate: '2027-01-04',
    });
    expect(isoWeekKey('2027-01-03')).toBe('2026-W53');
    expect(isoWeekKey('2027-01-04')).toBe('2027-W01');
    // ISO week 1 of 2021 starts on 2021-01-04; 2021-01-03 still belongs to 2020-W53.
    expect(isoWeekKey('2021-01-03')).toBe('2020-W53');
  });

  it('round-trips period keys and rejects malformed ones', () => {
    for (const period of [
      lastCompleteDigestPeriod('WEEKLY', '2027-01-05'),
      lastCompleteDigestPeriod('WEEKLY', '2026-01-07'),
      lastCompleteDigestPeriod('MONTHLY', '2027-01-15'),
    ]) {
      expect(digestPeriodFromKey(period.frequency, period.periodKey)).toEqual(period);
    }
    expect(digestPeriodFromKey('WEEKLY', '2027-W53')).toBeNull(); // 2027 has 52 ISO weeks
    expect(digestPeriodFromKey('WEEKLY', '2026-W00')).toBeNull();
    expect(digestPeriodFromKey('MONTHLY', '2026-13')).toBeNull();
    expect(digestPeriodFromKey('MONTHLY', '2026-W51')).toBeNull();
  });

  it('steps to the following period', () => {
    expect(followingDigestPeriod(lastCompleteDigestPeriod('MONTHLY', '2026-12-23'))).toMatchObject({
      periodKey: '2026-12',
      dueDate: '2027-01-01',
    });
    expect(followingDigestPeriod(lastCompleteDigestPeriod('WEEKLY', '2026-12-23'))).toMatchObject({
      periodKey: '2026-W52',
      dueDate: '2026-12-28',
    });
  });
});
