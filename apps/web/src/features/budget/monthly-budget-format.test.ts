import { describe, expect, it } from 'vitest';
import {
  clampPercent,
  digitsToMoneyString,
  formatMoneyDisplay,
  formatPercentDisplay,
  moneyStringToDigits,
  nextBudgetPeriod,
  parseBudgetPeriodFromParams,
  previousBudgetPeriod,
} from './monthly-budget-format';

describe('monthly budget formatting', () => {
  it('formats API money strings without float math', () => {
    expect(formatMoneyDisplay('3000000.00')).toBe('3.000.000đ');
    expect(formatMoneyDisplay('-200000.00')).toBe('-200.000đ');
    expect(formatMoneyDisplay('9999999999999999.99')).toBe('9.999.999.999.999.999,99đ');
    expect(formatMoneyDisplay('-0.00')).toBe('0đ');
  });

  it('formats and clamps percentages', () => {
    expect(formatPercentDisplay('83.3')).toBe('83,3%');
    expect(formatPercentDisplay('120.0')).toBe('120%');
    expect(formatPercentDisplay(null)).toBe('-');
    expect(clampPercent('120.0')).toBe(100);
    expect(clampPercent('-5')).toBe(0);
    expect(clampPercent(null)).toBe(0);
  });

  it('round-trips MoneyInput digits and API money strings', () => {
    expect(moneyStringToDigits('3000000.00')).toBe('3000000');
    expect(digitsToMoneyString('3000000')).toBe('3000000.00');
    expect(digitsToMoneyString('')).toBe('0.00');
  });

  it('reads the period from the URL and steps across year boundaries', () => {
    const now = new Date(2026, 11, 22);
    expect(parseBudgetPeriodFromParams(new URLSearchParams('year=2027&month=3'), now)).toEqual({
      year: 2027,
      month: 3,
    });
    expect(parseBudgetPeriodFromParams(new URLSearchParams('year=1999&month=13'), now)).toEqual({
      year: 2026,
      month: 12,
    });
    expect(previousBudgetPeriod({ year: 2027, month: 1 })).toEqual({ year: 2026, month: 12 });
    expect(nextBudgetPeriod({ year: 2026, month: 12 })).toEqual({ year: 2027, month: 1 });
    expect(previousBudgetPeriod({ year: 2000, month: 1 })).toBeNull();
  });
});
