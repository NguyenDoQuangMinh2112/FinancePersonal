import { describe, expect, it } from 'vitest';
import { isInQuietHours, localTimeOf } from './date';

describe('localTimeOf', () => {
  it('formats the wall-clock time in the zone as 24-hour HH:mm', () => {
    expect(localTimeOf(new Date('2026-12-23T16:30:00.000Z'), 'Asia/Ho_Chi_Minh')).toBe('23:30');
    expect(localTimeOf(new Date('2026-12-23T17:05:00.000Z'), 'Asia/Ho_Chi_Minh')).toBe('00:05');
    expect(localTimeOf(new Date('2026-12-23T17:05:00.000Z'), 'UTC')).toBe('17:05');
  });
});

describe('isInQuietHours', () => {
  it.each<[string, boolean]>([
    ['21:59', false],
    ['22:00', true],
    ['23:59', true],
    ['00:00', true],
    ['06:59', true],
    ['07:00', false],
    ['12:00', false],
  ])('22:00–07:00 wraps past midnight: %s → %s', (time, expected) => {
    expect(isInQuietHours(time, '22:00', '07:00')).toBe(expected);
  });

  it('treats a same-day window as [start, end) and an empty window as never quiet', () => {
    expect(isInQuietHours('12:59', '13:00', '15:00')).toBe(false);
    expect(isInQuietHours('13:00', '13:00', '15:00')).toBe(true);
    expect(isInQuietHours('15:00', '13:00', '15:00')).toBe(false);
    expect(isInQuietHours('13:00', '13:00', '13:00')).toBe(false);
  });
});
