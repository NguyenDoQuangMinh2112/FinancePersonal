import { describe, expect, it } from 'vitest';
import { formatLongDateVi, formatMillions, formatVnd } from './format';

describe('dashboard formatters', () => {
  it('formats whole VND amounts with vi-VN grouping', () => {
    expect(formatVnd(32_500_000)).toBe('32.500.000đ');
    expect(formatVnd(3_700_000)).toBe('3.700.000đ');
    expect(formatVnd(0)).toBe('0đ');
  });

  it('formats compact millions with typographic minus and optional plus', () => {
    expect(formatMillions(26_200_000)).toBe('26.2tr');
    expect(formatMillions(6_300_000)).toBe('6.3tr');
    expect(formatMillions(-5_000_000)).toBe('−5.0tr');
    expect(formatMillions(-5_000_000, { sign: true })).toBe('−5.0tr');
    expect(formatMillions(6_300_000, { sign: true })).toBe('+6.3tr');
    expect(formatMillions(0, { sign: true })).toBe('0.0tr');
  });

  it('formats ISO date-only strings as long Vietnamese dates', () => {
    expect(formatLongDateVi('2026-12-15')).toBe('Thứ Ba, 15 tháng 12, 2026');
    expect(formatLongDateVi('bad')).toBe('bad');
  });
});
