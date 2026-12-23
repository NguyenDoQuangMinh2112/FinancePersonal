import { describe, expect, it } from 'vitest';
import {
  balanceAfterExpense,
  budgetLineAfterPurchase,
  percentOneDecimal,
} from './purchase-preview';

describe('percentOneDecimal (mirror of the API helper)', () => {
  it('rounds to one decimal, half up', () => {
    expect(percentOneDecimal(2n, 3n)).toBe('66.7');
    expect(percentOneDecimal(1n, 8n)).toBe('12.5');
    expect(percentOneDecimal(1n, 16n)).toBe('6.3');
    expect(percentOneDecimal(0n, 100n)).toBe('0.0');
    expect(percentOneDecimal(-1n, 3n)).toBe('-33.3');
  });

  it('returns null without a planned amount', () => {
    expect(percentOneDecimal(500n, 0n)).toBeNull();
  });
});

describe('balanceAfterExpense', () => {
  it('takes the purchase off the current balance', () => {
    expect(balanceAfterExpense('12000000.00', 7_900_000)).toBe('4100000.00');
    expect(balanceAfterExpense('1000000.50', 2_000_000)).toBe('-999999.50');
  });

  it('returns null for a malformed balance or a non-positive, non-whole amount', () => {
    expect(balanceAfterExpense('abc', 1_000)).toBeNull();
    expect(balanceAfterExpense('1000.00', 0)).toBeNull();
    expect(balanceAfterExpense('1000.00', 1.5)).toBeNull();
  });
});

describe('budgetLineAfterPurchase', () => {
  const line = { plannedAmount: '6000000.00', actualAmount: '3000000.00' };

  it('adds the purchase to the month actual like the budgets service does', () => {
    expect(budgetLineAfterPurchase(line, 2_000_000)).toEqual({
      planned: '6000000.00',
      actual: '5000000.00',
      remaining: '1000000.00',
      utilizationPercent: '83.3',
    });
  });

  it('reports a negative remaining amount when the budget is exceeded', () => {
    expect(budgetLineAfterPurchase(line, 4_000_000)).toMatchObject({
      remaining: '-1000000.00',
      utilizationPercent: '116.7',
    });
  });

  it('has no percentage for a zero planned amount', () => {
    expect(
      budgetLineAfterPurchase({ plannedAmount: '0.00', actualAmount: '0.00' }, 100_000),
    ).toMatchObject({ utilizationPercent: null, remaining: '-100000.00' });
  });
});
