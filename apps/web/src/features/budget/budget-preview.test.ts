import { describe, expect, it } from 'vitest';
import { plannedPerDay } from './budget-preview';

describe('plannedPerDay', () => {
  it('divides the limit by the number of days in the selected month', () => {
    expect(plannedPerDay('3100000', 2027, 3)).toBe('100000');
    expect(plannedPerDay('3000000', 2027, 4)).toBe('100000');
  });

  it('handles February in leap and common years', () => {
    expect(plannedPerDay('2900000', 2028, 2)).toBe('100000');
    expect(plannedPerDay('2800000', 2027, 2)).toBe('100000');
  });

  it('rounds down to whole VND so the daily figure never exceeds the limit', () => {
    expect(plannedPerDay('1000000', 2027, 3)).toBe('32258');
    expect(plannedPerDay('10', 2027, 3)).toBe('0');
  });

  it('keeps exact integers beyond the float-safe range', () => {
    expect(plannedPerDay('9999999999999999', 2027, 4)).toBe('333333333333333');
  });

  it('returns null for empty, zero, non-digit amounts or an invalid month', () => {
    expect(plannedPerDay('', 2027, 3)).toBeNull();
    expect(plannedPerDay('000', 2027, 3)).toBeNull();
    expect(plannedPerDay('12.5', 2027, 3)).toBeNull();
    expect(plannedPerDay('100000', 2027, 13)).toBeNull();
  });
});
