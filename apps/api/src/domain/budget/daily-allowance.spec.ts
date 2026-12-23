import { describe, expect, it } from 'vitest';
import { calculateDailyAllowance, type DailyAllowanceInput } from './daily-allowance';

function plan(overrides: Partial<DailyAllowanceInput> = {}) {
  return calculateDailyAllowance({
    totalAmount: 2_000_000n,
    startDate: '2026-12-01',
    days: 30,
    today: '2026-12-01',
    spentByDate: new Map(),
    ...overrides,
  });
}

describe('calculateDailyAllowance (same numbers as the /budgets page)', () => {
  it('splits 2.000.000đ over 30 days into whole-VND allowances', () => {
    const result = plan();
    expect(result.status).toBe('ACTIVE_OK');
    expect(result.periodEnd).toBe('2026-12-30');
    expect(result.baseDailyAllowance).toBe(66_666n);
    expect(result.today).toMatchObject({ date: '2026-12-01', allowance: 66_667n, spent: 0n });
    expect(result.tomorrow).toMatchObject({ allowance: 66_667n, reduced: false });
    expect(result.remainingBudget).toBe(2_000_000n);
  });

  it('re-spreads day-1 overspending: 60.000đ / 2 days, 50.000đ spent → 10.000đ tomorrow', () => {
    const spentByDate = new Map([['2026-12-01', 50_000n]]);
    const dayOne = plan({ totalAmount: 60_000n, days: 2, spentByDate });
    expect(dayOne.status).toBe('TODAY_OVER');
    expect(dayOne.today).toMatchObject({ allowance: 30_000n, spent: 50_000n });
    expect(dayOne.tomorrow).toEqual({
      date: '2026-12-02',
      allowance: 10_000n,
      initialAllowance: 30_000n,
      spent: 0n,
      reduced: true,
    });
    expect(dayOne.remainingBudget).toBe(10_000n);

    const dayTwo = plan({ totalAmount: 60_000n, days: 2, spentByDate, today: '2026-12-02' });
    expect(dayTwo.status).toBe('ACTIVE_OK');
    expect(dayTwo.today).toMatchObject({ allowance: 10_000n, spent: 0n });
    expect(dayTwo.tomorrow).toBeNull();
  });

  it('carries unspent allowance forward', () => {
    const result = plan({
      totalAmount: 60_000n,
      days: 2,
      today: '2026-12-02',
      spentByDate: new Map([['2026-12-01', 10_000n]]),
    });
    expect(result.today?.allowance).toBe(50_000n);
  });

  it('exhausts later days to 0đ and reports the exhausted budget', () => {
    const over = plan({
      totalAmount: 100_000n,
      days: 2,
      spentByDate: new Map([['2026-12-01', 150_000n]]),
    });
    expect(over.status).toBe('TODAY_OVER');
    expect(over.tomorrow).toMatchObject({ allowance: 0n, initialAllowance: 50_000n });
    expect(over.remainingBudget).toBe(-50_000n);

    const exhausted = plan({
      totalAmount: 60_000n,
      days: 2,
      today: '2026-12-02',
      spentByDate: new Map([['2026-12-01', 60_000n]]),
    });
    expect(exhausted.status).toBe('BUDGET_EXHAUSTED');
    expect(exhausted.today?.allowance).toBe(0n);
  });

  it('reports NOT_STARTED before and ENDED after the period', () => {
    expect(plan({ today: '2026-11-20' }).status).toBe('NOT_STARTED');
    const ended = plan({ today: '2027-01-05', spentByDate: new Map([['2026-12-10', 40_000n]]) });
    expect(ended.status).toBe('ENDED');
    expect(ended.today).toBeNull();
    expect(ended.totalSpent).toBe(40_000n);
  });
});
