import { describe, expect, it } from 'vitest';
import {
  buildSavingsHistory,
  calculateAnnualGoalProgress,
  calculateSavingsGoalProgress,
  daysBetween,
  monthsInclusive,
  summarizeAnnualGoals,
  summarizeSavingsGoals,
} from './goal-calculations';
import type { AmountAnnualGoal, CountAnnualGoal, SavingsEntry, SavingsGoal } from './types';

const TODAY = '2027-03-15';

function amountGoal(overrides: Partial<AmountAnnualGoal> = {}): AmountAnnualGoal {
  return {
    id: 'goal-amount',
    kind: 'AMOUNT',
    year: 2027,
    title: 'Tiết kiệm 120.000.000đ',
    category: 'savings',
    startDate: '2027-01-01',
    deadline: '2027-12-31',
    status: 'ACTIVE',
    targetAmount: 120_000_000,
    monthlyAllocationOverride: null,
    linkedSavingsGoalIds: ['sg-a'],
    createdAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function countGoal(overrides: Partial<CountAnnualGoal> = {}): CountAnnualGoal {
  return {
    id: 'goal-count',
    kind: 'COUNT',
    year: 2027,
    title: 'Đi du lịch 3 lần',
    category: 'travel',
    startDate: '2027-01-01',
    deadline: '2027-12-31',
    status: 'ACTIVE',
    targetCount: 3,
    currentCount: 1,
    createdAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function savingsGoal(overrides: Partial<SavingsGoal> = {}): SavingsGoal {
  return {
    id: 'sg-a',
    name: 'Quỹ khẩn cấp',
    type: 'EMERGENCY',
    targetAmount: 20_000_000,
    startDate: '2027-02-01',
    deadline: '2027-11-30',
    status: 'ACTIVE',
    linkedAnnualGoalId: null,
    createdAt: '2027-02-01T00:00:00.000Z',
    ...overrides,
  };
}

function entry(overrides: Partial<SavingsEntry> = {}): SavingsEntry {
  return {
    id: 'entry-1',
    goalId: 'sg-a',
    kind: 'CONTRIBUTE',
    amount: 1_000_000,
    date: '2027-02-10',
    createdAt: '2027-02-10T09:00:00.000Z',
    ...overrides,
  };
}

describe('date helpers', () => {
  it('counts inclusive calendar months', () => {
    expect(monthsInclusive('2027-01-01', '2027-12-31')).toBe(12);
    expect(monthsInclusive('2027-02-15', '2027-03-01')).toBe(2);
    expect(monthsInclusive('2027-03-01', '2027-03-31')).toBe(1);
    expect(monthsInclusive('not-a-date', '2027-03-01')).toBe(0);
  });

  it('counts whole days and handles earlier targets', () => {
    expect(daysBetween('2027-03-15', '2027-03-20')).toBe(5);
    expect(daysBetween('2027-03-15', '2027-03-10')).toBe(-5);
    expect(daysBetween('2027-03-15', '2027-03-15')).toBe(0);
  });
});

describe('annual goal progress', () => {
  it('sums net contributions of linked goals inside the goal dates only', () => {
    const entries = [
      entry({ id: 'e1', amount: 10_000_000, date: '2027-01-10' }),
      entry({ id: 'e2', kind: 'WITHDRAW', amount: 2_000_000, date: '2027-02-10' }),
      entry({ id: 'e3', goalId: 'sg-other', amount: 5_000_000, date: '2027-02-10' }),
      entry({ id: 'e4', amount: 1_000_000, date: '2026-12-31' }),
    ];

    const progress = calculateAnnualGoalProgress(amountGoal(), entries, TODAY);

    expect(progress.saved).toBe(8_000_000);
    expect(progress.target).toBe(120_000_000);
    expect(progress.progressPct).toBe(7);
    expect(progress.remaining).toBe(112_000_000);
    expect(progress.monthlyAllocation).toBe(10_000_000);
    expect(progress.monthsLeft).toBe(10);
    expect(progress.requiredMonthly).toBe(11_200_000);
  });

  it('prefers the stored monthly allocation override', () => {
    const progress = calculateAnnualGoalProgress(
      amountGoal({ monthlyAllocationOverride: 5_000_000 }),
      [],
      TODAY,
    );

    expect(progress.monthlyAllocation).toBe(5_000_000);
  });

  it('tracks count goals without monetary fields', () => {
    const progress = calculateAnnualGoalProgress(countGoal(), [], TODAY);

    expect(progress.saved).toBe(1);
    expect(progress.target).toBe(3);
    expect(progress.progressPct).toBe(33);
    expect(progress.remaining).toBe(2);
    expect(progress.monthlyAllocation).toBeNull();
    expect(progress.requiredMonthly).toBe(1);
  });

  it('returns no required monthly amount after the deadline', () => {
    const progress = calculateAnnualGoalProgress(amountGoal({ deadline: '2027-01-31' }), [], TODAY);

    expect(progress.monthsLeft).toBe(0);
    expect(progress.requiredMonthly).toBeNull();
    expect(progress.daysLeft).toBeLessThan(0);
  });
});

describe('savings goal progress', () => {
  it('computes balance, percentage and monthly pace', () => {
    const entries = [
      entry({ id: 'e1', amount: 3_000_000, date: '2027-02-10' }),
      entry({ id: 'e2', amount: 2_000_000, date: '2027-03-10' }),
      entry({ id: 'e3', amount: 1_000_000, date: '2027-03-28' }),
    ];

    const progress = calculateSavingsGoalProgress(savingsGoal(), entries, TODAY);

    expect(progress.balance).toBe(6_000_000);
    expect(progress.contributed).toBe(6_000_000);
    expect(progress.withdrawn).toBe(0);
    expect(progress.progressPct).toBe(30);
    expect(progress.remaining).toBe(14_000_000);
    expect(progress.monthsLeft).toBe(9);
    expect(progress.monthlyNeeded).toBe(1_555_556);
  });

  it('subtracts withdrawals from the balance', () => {
    const entries = [
      entry({ id: 'e1', amount: 5_000_000 }),
      entry({ id: 'e2', kind: 'WITHDRAW', amount: 2_000_000 }),
    ];

    const progress = calculateSavingsGoalProgress(savingsGoal(), entries, TODAY);

    expect(progress.balance).toBe(3_000_000);
    expect(progress.contributed).toBe(5_000_000);
    expect(progress.withdrawn).toBe(2_000_000);
    expect(progress.progressPct).toBe(15);
  });

  it('returns null pace without a deadline and after the deadline', () => {
    const noDeadline = calculateSavingsGoalProgress(savingsGoal({ deadline: null }), [], TODAY);
    expect(noDeadline.monthsLeft).toBeNull();
    expect(noDeadline.monthlyNeeded).toBeNull();

    const passed = calculateSavingsGoalProgress(savingsGoal({ deadline: '2027-02-28' }), [], TODAY);
    expect(passed.monthsLeft).toBe(0);
    expect(passed.monthlyNeeded).toBeNull();
  });

  it('needs nothing more once the target is reached', () => {
    const progress = calculateSavingsGoalProgress(
      savingsGoal({ targetAmount: 5_000_000 }),
      [entry({ amount: 5_000_000 })],
      TODAY,
    );

    expect(progress.progressPct).toBe(100);
    expect(progress.remaining).toBe(0);
    expect(progress.monthlyNeeded).toBe(0);
  });

  it('builds a chronological history with a running balance', () => {
    const rows = buildSavingsHistory('sg-a', [
      entry({ id: 'later', amount: 2_000_000, date: '2027-03-01' }),
      entry({ id: 'earlier', amount: 3_000_000, date: '2027-02-01' }),
      entry({ id: 'out', goalId: 'sg-other', amount: 9_000_000, date: '2027-02-15' }),
    ]);

    expect(rows.map((row) => row.id)).toEqual(['earlier', 'later']);
    expect(rows.map((row) => row.balanceAfter)).toEqual([3_000_000, 5_000_000]);
  });
});

describe('summary strips', () => {
  it('counts only active/achieved amount goals toward the annual target', () => {
    const goals = [
      amountGoal({ id: 'a', targetAmount: 120_000_000 }),
      amountGoal({
        id: 'b',
        targetAmount: 30_000_000,
        status: 'ACHIEVED',
        linkedSavingsGoalIds: [],
      }),
      amountGoal({ id: 'c', targetAmount: 50_000_000, status: 'PAUSED' }),
      amountGoal({ id: 'd', targetAmount: 40_000_000, status: 'CANCELLED' }),
      countGoal(),
    ];
    const entries = [entry({ goalId: 'sg-a', amount: 30_000_000 })];

    const summary = summarizeAnnualGoals(goals, entries, TODAY);

    expect(summary.goalCount).toBe(3);
    expect(summary.target).toBe(150_000_000);
    expect(summary.saved).toBe(30_000_000);
    expect(summary.remaining).toBe(120_000_000);
    expect(summary.progressPct).toBe(20);
  });

  it('summarizes active and achieved savings funds', () => {
    const goals = [
      savingsGoal({ id: 'a', targetAmount: 60_000_000 }),
      savingsGoal({ id: 'b', targetAmount: 20_000_000, status: 'ACHIEVED' }),
      savingsGoal({ id: 'c', targetAmount: 10_000_000, status: 'CANCELLED' }),
    ];
    const entries = [
      entry({ goalId: 'a', amount: 30_000_000 }),
      entry({ goalId: 'b', amount: 10_000_000 }),
      entry({ goalId: 'c', amount: 9_000_000 }),
    ];

    const summary = summarizeSavingsGoals(goals, entries, TODAY);

    expect(summary.activeCount).toBe(2);
    expect(summary.target).toBe(80_000_000);
    expect(summary.balance).toBe(40_000_000);
    expect(summary.progressPct).toBe(50);
  });
});
