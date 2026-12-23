import { describe, expect, it } from 'vitest';
import {
  annualGoalPreview,
  formatMonthYear,
  savingsEntryPreview,
  savingsPlanPreview,
} from './goal-preview';

describe('savingsPlanPreview (mirrors the API monthlyNeeded)', () => {
  const plan = (overrides: Partial<Parameters<typeof savingsPlanPreview>[0]>) =>
    savingsPlanPreview({
      target: '50000000.00',
      saved: '0.00',
      deadline: '2027-12-31',
      today: '2026-12-23',
      ...overrides,
    });

  it('spreads what is missing over this month through the deadline month, rounded up', () => {
    // Dec 2026 … Dec 2027 = 13 months; 50.000.000 / 13 = 3.846.153,8 → 3.846.154.
    expect(plan({})).toEqual({
      kind: 'monthly',
      monthly: '3846154.00',
      months: 13,
      remaining: '50000000.00',
    });
    expect(plan({ saved: '30000000.00', target: '60000000.00' })).toMatchObject({
      monthly: '2307693.00',
      remaining: '30000000.00',
    });
    expect(plan({ target: '12000000.00', today: '2027-01-15', deadline: '2027-12-01' })).toEqual(
      expect.objectContaining({ monthly: '1000000.00', months: 12 }),
    );
    expect(plan({ deadline: '2026-12-31' })).toMatchObject({ monthly: '50000000.00', months: 1 });
  });

  it('covers a reached target, a passed deadline and an open-ended fund', () => {
    expect(plan({ saved: '50000000.00' })).toEqual({ kind: 'reached' });
    expect(plan({ deadline: '2026-12-01' })).toEqual({ kind: 'overdue' });
    expect(plan({ deadline: '', saved: '25000000.00' })).toEqual({
      kind: 'no-deadline',
      progress: '50.0',
    });
  });

  it('stays empty until the inputs are usable', () => {
    expect(plan({ target: '' })).toBeNull();
    expect(plan({ target: '0.00' })).toBeNull();
    expect(plan({ deadline: '2027-02-30' })).toBeNull();
  });
});

describe('annualGoalPreview (mirrors the API effectiveMonthlyAllocation / requiredMonthlyAmount)', () => {
  const preview = (overrides: Partial<Parameters<typeof annualGoalPreview>[0]>) =>
    annualGoalPreview({
      target: '120000000.00',
      allocation: '',
      current: null,
      startDate: '2027-01-01',
      deadline: '2027-12-31',
      today: '2026-12-23',
      ...overrides,
    });

  it('splits a future goal over its own months', () => {
    expect(preview({})).toEqual({
      allocation: '10000000.00',
      periodMonths: 12,
      required: '10000000.00',
      remaining: '120000000.00',
      fromDate: '2027-01-01',
      monthsLeft: 12,
    });
  });

  it('rounds half up on cents like the API, not up to whole đồng', () => {
    // 100.000.000 / 12 = 8.333.333,333… → 8.333.333,33.
    expect(preview({ target: '100000000.00' })).toMatchObject({
      allocation: '8333333.33',
      required: '8333333.33',
    });
  });

  it('counts the remaining months from today once the goal has started', () => {
    expect(preview({ current: '30000000.00', today: '2027-07-15' })).toMatchObject({
      allocation: '10000000.00',
      required: '15000000.00',
      remaining: '90000000.00',
      fromDate: '2027-07-15',
      monthsLeft: 6,
    });
  });

  it('keeps a typed allocation and reports passed deadlines and reached targets', () => {
    expect(preview({ allocation: '5000000.00' })?.allocation).toBe('5000000.00');
    expect(preview({ today: '2028-01-02' })?.required).toBeNull();
    expect(preview({ current: '120000000.00' })).toMatchObject({
      required: '0.00',
      remaining: '0.00',
    });
  });

  it('stays empty until the inputs are usable', () => {
    expect(preview({ target: '' })).toBeNull();
    expect(preview({ allocation: '0.00' })).toBeNull();
    expect(preview({ startDate: '2027-06-01', deadline: '2027-03-01' })).toBeNull();
  });
});

describe('savingsEntryPreview', () => {
  const entry = (overrides: Partial<Parameters<typeof savingsEntryPreview>[0]>) =>
    savingsEntryPreview({
      target: '60000000.00',
      balance: '30000000.00',
      amount: '5000000.00',
      direction: 'CONTRIBUTE',
      ...overrides,
    });

  it('adds a deposit and subtracts a withdrawal, with the API percent rounding', () => {
    expect(entry({})).toEqual({
      balance: '35000000.00',
      progress: '58.3',
      remaining: '25000000.00',
    });
    expect(entry({ direction: 'WITHDRAW' })).toEqual({
      balance: '25000000.00',
      progress: '41.7',
      remaining: '35000000.00',
    });
    expect(entry({ amount: '30000000.00' })).toEqual({
      balance: '60000000.00',
      progress: '100.0',
      remaining: '0.00',
    });
  });

  it('replaces the old amount when an entry is edited', () => {
    expect(entry({ amount: '8000000.00', previousAmount: '5000000.00' })?.balance).toBe(
      '33000000.00',
    );
  });

  it('shows nothing for incomplete input or a withdrawal larger than the fund', () => {
    expect(entry({ amount: '' })).toBeNull();
    expect(entry({ target: '' })).toBeNull();
    expect(entry({ direction: 'WITHDRAW', amount: '30000001.00' })).toBeNull();
  });
});

it('formats a date key as month/year', () => {
  expect(formatMonthYear('2027-12-31')).toBe('12/2027');
});
