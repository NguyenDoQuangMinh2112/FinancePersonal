import { describe, expect, it } from 'vitest';
import type { RecurringRuleDto } from '@finmate/contracts';
import {
  isRuleLive,
  monthlyEquivalentCents,
  summarizeRecurringBurden,
  upcomingOccurrenceDates,
} from './recurring-insights';

type Rule = Pick<
  RecurringRuleDto,
  | 'type'
  | 'amount'
  | 'frequency'
  | 'interval'
  | 'startDate'
  | 'endDate'
  | 'nextOccurrenceDate'
  | 'isActive'
>;

function rule(overrides: Partial<Rule>): Rule {
  return {
    type: 'EXPENSE',
    amount: '100000.00',
    frequency: 'MONTHLY',
    interval: 1,
    startDate: '2026-01-15',
    endDate: null,
    nextOccurrenceDate: '2027-01-15',
    isActive: true,
    ...overrides,
  };
}

const vnd = (amount: number) => BigInt(amount) * 100n;

describe('monthlyEquivalentCents', () => {
  it('normalizes each frequency to an average month, rounded to whole VND', () => {
    expect(monthlyEquivalentCents(vnd(260_000), 'MONTHLY', 1)).toBe(vnd(260_000));
    expect(monthlyEquivalentCents(vnd(1_200_000), 'YEARLY', 1)).toBe(vnd(100_000));
    // 52 weeks / 12 months: 433,333.33 → 433,333
    expect(monthlyEquivalentCents(vnd(100_000), 'WEEKLY', 1)).toBe(vnd(433_333));
    // 365 days / 12 months: 1,520,833.33 → 1,520,833
    expect(monthlyEquivalentCents(vnd(50_000), 'DAILY', 1)).toBe(vnd(1_520_833));
    // 0.5 rounds up
    expect(monthlyEquivalentCents(vnd(6), 'YEARLY', 1)).toBe(vnd(1));
  });

  it('divides by the interval', () => {
    expect(monthlyEquivalentCents(vnd(300_000), 'MONTHLY', 3)).toBe(vnd(100_000));
    expect(monthlyEquivalentCents(vnd(100_000), 'WEEKLY', 2)).toBe(vnd(216_667));
    expect(monthlyEquivalentCents(vnd(2_400_000), 'YEARLY', 2)).toBe(vnd(100_000));
  });
});

describe('isRuleLive', () => {
  it('excludes paused rules and rules past their end date', () => {
    expect(isRuleLive(rule({}))).toBe(true);
    expect(isRuleLive(rule({ isActive: false }))).toBe(false);
    expect(isRuleLive(rule({ endDate: '2027-01-15' }))).toBe(true);
    expect(isRuleLive(rule({ endDate: '2027-01-14' }))).toBe(false);
  });
});

describe('summarizeRecurringBurden', () => {
  it('totals live expense and income rules per month, largest first', () => {
    const netflix = rule({ amount: '260000.00' });
    const gym = rule({ amount: '100000.00', frequency: 'WEEKLY' });
    const insurance = rule({ amount: '1200000.00', frequency: 'YEARLY' });
    const salary = rule({ type: 'INCOME', amount: '20000000.00' });
    const paused = rule({ amount: '999000.00', isActive: false });
    const ended = rule({ amount: '500000.00', endDate: '2026-12-15' });

    const burden = summarizeRecurringBurden([netflix, gym, insurance, salary, paused, ended]);

    expect(burden.expenseMonthlyCents).toBe(vnd(260_000 + 433_333 + 100_000));
    expect(burden.incomeMonthlyCents).toBe(vnd(20_000_000));
    expect(burden.lines.map((line) => line.rule)).toEqual([salary, gym, netflix, insurance]);
    expect(burden.expenseByFrequency).toEqual({
      DAILY: { count: 0, monthlyCents: 0n },
      WEEKLY: { count: 1, monthlyCents: vnd(433_333) },
      MONTHLY: { count: 1, monthlyCents: vnd(260_000) },
      YEARLY: { count: 1, monthlyCents: vnd(100_000) },
    });
  });

  it('is all zeros without live rules', () => {
    const burden = summarizeRecurringBurden([rule({ isActive: false })]);
    expect(burden.expenseMonthlyCents).toBe(0n);
    expect(burden.incomeMonthlyCents).toBe(0n);
    expect(burden.lines).toEqual([]);
  });
});

describe('upcomingOccurrenceDates', () => {
  it('lists anchor-derived dates in the window, month-end clamped', () => {
    const monthEnd = rule({ startDate: '2026-10-31', nextOccurrenceDate: '2026-12-31' });
    expect(upcomingOccurrenceDates(monthEnd, '2026-12-23', '2027-03-31')).toEqual([
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
    ]);
  });

  it('starts at the next pending occurrence, not at already generated ones', () => {
    const weekly = rule({
      frequency: 'WEEKLY',
      startDate: '2026-12-02',
      nextOccurrenceDate: '2026-12-30',
    });
    // 2026-12-23 is a scheduled Wednesday but was already generated.
    expect(upcomingOccurrenceDates(weekly, '2026-12-23', '2027-01-13')).toEqual([
      '2026-12-30',
      '2027-01-06',
      '2027-01-13',
    ]);
  });

  it('skips missed past dates when the scheduler is behind and stops at the end date', () => {
    const daily = rule({
      frequency: 'DAILY',
      interval: 2,
      startDate: '2026-12-01',
      nextOccurrenceDate: '2026-12-15',
      endDate: '2026-12-29',
    });
    expect(upcomingOccurrenceDates(daily, '2026-12-23', '2027-01-31')).toEqual([
      '2026-12-23',
      '2026-12-25',
      '2026-12-27',
      '2026-12-29',
    ]);
  });

  it('returns nothing when the next occurrence is after the window', () => {
    const yearly = rule({
      frequency: 'YEARLY',
      startDate: '2026-03-01',
      nextOccurrenceDate: '2027-03-01',
    });
    expect(upcomingOccurrenceDates(yearly, '2026-12-23', '2027-01-22')).toEqual([]);
  });
});
