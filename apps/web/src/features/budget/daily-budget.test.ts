import { describe, expect, it } from 'vitest';
import { calculateDailyBudget, toLocalDateKey } from './daily-budget';
import { DEFAULT_BUDGET_AMOUNT, DEFAULT_BUDGET_DAYS, DEFAULT_INCLUDED_CATEGORY_IDS } from './types';
import type { DailyBudgetConfig, DailyBudgetTransaction } from './types';

function config(overrides: Partial<DailyBudgetConfig> = {}): DailyBudgetConfig {
  return {
    enabled: true,
    totalAmount: 2_000_000,
    startDate: '2026-12-01',
    days: 30,
    includedCategoryIds: [...DEFAULT_INCLUDED_CATEGORY_IDS],
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function expense(
  amount: number,
  transactionDate: string,
  categoryId = 'food',
  type = 'EXPENSE',
): DailyBudgetTransaction {
  return { type, amount, transactionDate, categoryId };
}

describe('calculateDailyBudget', () => {
  it('is off by default and returns no calendar when disabled', () => {
    const plan = calculateDailyBudget(
      config({ enabled: false }),
      [expense(50_000, '2026-12-01')],
      '2026-12-01',
    );

    expect(plan.status).toBe('DISABLED');
    expect(plan.days).toHaveLength(0);
    expect(plan.todayAllowance).toBeNull();
    expect(plan.remainingBudget).toBe(0);
    expect(plan.config.enabled).toBe(false);
  });

  it('splits 2.000.000đ over 30 days into whole-VND daily allowances summing to the budget', () => {
    const plan = calculateDailyBudget(config(), [], '2026-12-01');

    expect(plan.status).toBe('ACTIVE_OK');
    expect(plan.periodStart).toBe('2026-12-01');
    expect(plan.periodEnd).toBe('2026-12-30');
    expect(plan.days).toHaveLength(30);
    expect(plan.baseDailyAllowance).toBe(66_666);
    expect(plan.todayAllowance).toBe(66_667);
    expect(plan.tomorrowAllowance).toBe(66_667);
    expect(plan.tomorrowReduced).toBe(false);

    const total = plan.days.reduce((sum, day) => sum + day.allowance, 0);
    expect(total).toBe(2_000_000);
    for (const day of plan.days) {
      expect(Number.isInteger(day.allowance)).toBe(true);
      expect(day.allowance).toBeGreaterThanOrEqual(66_666);
      expect(day.allowance).toBeLessThanOrEqual(66_667);
    }
  });

  it('reduces the next day to 10.000đ after spending 50.000đ on day 1 of a 60.000đ / 2-day budget', () => {
    const plan = calculateDailyBudget(
      config({ totalAmount: 60_000, startDate: '2026-12-01', days: 2 }),
      [expense(50_000, '2026-12-01')],
      '2026-12-01',
    );

    expect(plan.status).toBe('TODAY_OVER');
    expect(plan.todayAllowance).toBe(30_000);
    expect(plan.spentToday).toBe(50_000);
    expect(plan.todayOverspentBy).toBe(20_000);
    expect(plan.todayRemaining).toBe(-20_000);
    expect(plan.tomorrowDate).toBe('2026-12-02');
    expect(plan.tomorrowAllowance).toBe(10_000);
    expect(plan.tomorrowInitialAllowance).toBe(30_000);
    expect(plan.tomorrowReduced).toBe(true);
    expect(plan.futureReducedDays.map((day) => day.date)).toEqual(['2026-12-02']);
    expect(plan.remainingBudget).toBe(10_000);

    const tomorrow = plan.days[1];
    expect(tomorrow).toMatchObject({
      date: '2026-12-02',
      allowance: 10_000,
      initialAllowance: 30_000,
      spent: 0,
      remaining: 10_000,
      reduced: true,
      status: 'FUTURE_REDUCED',
    });

    const yesterday = plan.days[0];
    expect(yesterday).toMatchObject({
      date: '2026-12-01',
      allowance: 30_000,
      spent: 50_000,
      overspentBy: 20_000,
      remaining: -20_000,
      isToday: true,
      status: 'TODAY_OVER',
    });
  });

  it('shows only the reduced 10.000đ allowance on day 2 when day 1 overspending is already in the past', () => {
    const plan = calculateDailyBudget(
      config({ totalAmount: 60_000, startDate: '2026-12-01', days: 2 }),
      [expense(50_000, '2026-12-01')],
      '2026-12-02',
    );

    expect(plan.status).toBe('ACTIVE_OK');
    expect(plan.todayAllowance).toBe(10_000);
    expect(plan.todayRemaining).toBe(10_000);
    expect(plan.todayOverspentBy).toBe(0);
    expect(plan.days[0]).toMatchObject({
      date: '2026-12-01',
      isPast: true,
      status: 'PAST_OVER',
      allowance: 30_000,
      spent: 50_000,
      overspentBy: 20_000,
    });
    expect(plan.days[1]).toMatchObject({
      date: '2026-12-02',
      isToday: true,
      status: 'TODAY_OK',
      allowance: 10_000,
      spent: 0,
    });
  });

  it('carries unspent allowance forward to later days without marking them reduced', () => {
    const plan = calculateDailyBudget(
      config({ totalAmount: 60_000, startDate: '2026-12-01', days: 2 }),
      [expense(10_000, '2026-12-01')],
      '2026-12-02',
    );

    expect(plan.status).toBe('ACTIVE_OK');
    expect(plan.todayAllowance).toBe(50_000);
    expect(plan.futureReducedDays).toHaveLength(0);
    expect(plan.days[1]?.status).toBe('TODAY_OK');
    expect(plan.remainingBudget).toBe(50_000);
  });

  it('exhausts future days to 0đ when earlier overspending uses the whole budget', () => {
    const plan = calculateDailyBudget(
      config({ totalAmount: 100_000, startDate: '2026-12-01', days: 2 }),
      [expense(150_000, '2026-12-01')],
      '2026-12-01',
    );

    expect(plan.status).toBe('TODAY_OVER');
    expect(plan.todayOverspentBy).toBe(100_000);
    expect(plan.tomorrowAllowance).toBe(0);
    expect(plan.remainingBudget).toBe(-50_000);
    expect(plan.days[1]).toMatchObject({
      date: '2026-12-02',
      allowance: 0,
      initialAllowance: 50_000,
      reduced: true,
      status: 'FUTURE_EXHAUSTED',
    });
  });

  it('ignores rent/housing, income, unselected categories and out-of-period spending', () => {
    const transactions: DailyBudgetTransaction[] = [
      expense(5_000_000, '2026-12-01', 'housing'),
      expense(15_000_000, '2026-12-01', 'salary', 'INCOME'),
      expense(80_000, '2026-12-01', 'shopping'),
      expense(40_000, '2026-12-01', 'food'),
      expense(90_000, '2026-11-30', 'food'),
      expense(95_000, '2026-12-31', 'food'),
    ];
    const plan = calculateDailyBudget(
      config({
        includedCategoryIds: ['food', 'transport', 'fun'],
      }),
      transactions,
      '2026-12-01',
    );

    expect(plan.totalSpent).toBe(40_000);
    expect(plan.spentToday).toBe(40_000);
    expect(plan.remainingBudget).toBe(1_960_000);
    expect(plan.todayAllowance).toBe(66_667);
    expect(plan.todayRemaining).toBe(26_667);
    expect(plan.status).toBe('ACTIVE_OK');
  });

  it('recognizes the rent category as separate from included defaults', () => {
    expect(DEFAULT_INCLUDED_CATEGORY_IDS).not.toContain('housing');
    expect(DEFAULT_BUDGET_AMOUNT).toBe(2_000_000);
    expect(DEFAULT_BUDGET_DAYS).toBe(30);
  });

  it('reports NOT_STARTED before the period and ENDED after the period', () => {
    const future = calculateDailyBudget(config(), [], '2026-11-20');
    expect(future.status).toBe('NOT_STARTED');
    expect(future.todayAllowance).toBeNull();
    expect(future.days).toHaveLength(30);
    expect(future.days[0]?.status).toBe('FUTURE_PLANNED');

    const ended = calculateDailyBudget(
      config({ totalAmount: 60_000, startDate: '2026-12-01', days: 2 }),
      [expense(45_000, '2026-12-01'), expense(10_000, '2026-12-02')],
      '2026-12-03',
    );
    expect(ended.status).toBe('ENDED');
    expect(ended.remainingBudget).toBe(5_000);
    expect(ended.totalSpent).toBe(55_000);
  });

  it('reports BUDGET_EXHAUSTED today when the whole budget was spent without overspending today', () => {
    const plan = calculateDailyBudget(
      config({ totalAmount: 100_000, startDate: '2026-12-01', days: 2 }),
      [expense(100_000, '2026-12-01')],
      '2026-12-02',
    );

    expect(plan.status).toBe('BUDGET_EXHAUSTED');
    expect(plan.remainingBudget).toBe(0);
    expect(plan.todayAllowance).toBe(0);
    expect(plan.todayRemaining).toBe(0);
    expect(plan.todayOverspentBy).toBe(0);
    expect(plan.remainingBudget).toBe(0);
  });

  it('falls back to local calendar date formatting when no today key is passed', () => {
    const plan = calculateDailyBudget(config({ startDate: toLocalDateKey(), days: 30 }), []);
    expect(plan.today).toBe(toLocalDateKey());
    expect(plan.todayAllowance).not.toBeNull();
  });
});
