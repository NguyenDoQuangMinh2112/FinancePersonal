import { describe, expect, it } from 'vitest';
import { balanceAfter, balanceDirection } from './balance-preview';

describe('balanceDirection', () => {
  it('takes money out for expenses and puts it in for income and refunds', () => {
    expect(balanceDirection('EXPENSE')).toBe(-1);
    expect(balanceDirection('INCOME')).toBe(1);
    expect(balanceDirection('REFUND')).toBe(1);
  });
});

describe('balanceAfter', () => {
  it('applies a new expense or income to the current balance', () => {
    expect(balanceAfter('100000.00', -1, '250000.00')).toBe('-150000.00');
    expect(balanceAfter('100000.00', 1, '250000.00')).toBe('350000.00');
  });

  it('applies only the difference when an existing amount is edited', () => {
    expect(balanceAfter('100000.00', -1, '500000.00', '450000.50')).toBe('50000.50');
    expect(balanceAfter('15000000.00', 1, '0', '10000000.00')).toBe('5000000.00');
    expect(balanceAfter('100000.00', -1, '450000.00', '450000.00')).toBeNull();
  });

  it('moves a transfer out of one account and into the other', () => {
    expect(balanceAfter('15000000.00', -1, '1000000.00')).toBe('14000000.00');
    expect(balanceAfter('1250000.00', 1, '1000000.00')).toBe('2250000.00');
  });

  it('stays exact beyond the float range and keeps sub-đồng remainders', () => {
    expect(balanceAfter('9999999999999999.99', -1, '0.01')).toBe('9999999999999999.98');
    expect(balanceAfter('0.00', -1, '0.50')).toBe('-0.50');
  });

  it('returns null for blank or malformed values', () => {
    expect(balanceAfter('100000.00', -1, '')).toBeNull();
    expect(balanceAfter('abc', 1, '1000.00')).toBeNull();
  });
});
