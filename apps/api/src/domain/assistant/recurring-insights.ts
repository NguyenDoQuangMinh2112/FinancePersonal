import type { RecurringFrequency, RecurringRuleDto } from '@finmate/contracts';
import { toCents } from '../../common/money';
import { firstOccurrenceOnOrAfter, occurrenceDateAt } from '../dates/recurring';

/**
 * Pure recurring-rule insights for Milo (§4.3.9): monthly-equivalent burden and the
 * occurrences a rule will still generate inside a date window. Read-only estimates.
 */

type ScheduleRule = Pick<
  RecurringRuleDto,
  'frequency' | 'interval' | 'startDate' | 'endDate' | 'nextOccurrenceDate'
>;
type BurdenRule = ScheduleRule & Pick<RecurringRuleDto, 'type' | 'amount' | 'isActive'>;

const OCCURRENCES_PER_YEAR: Record<RecurringFrequency, bigint> = {
  DAILY: 365n,
  WEEKLY: 52n,
  MONTHLY: 12n,
  YEARLY: 1n,
};

/** Average monthly amount of one rule (per year / 12 / interval), rounded half up to whole VND. */
export function monthlyEquivalentCents(
  amountCents: bigint,
  frequency: RecurringFrequency,
  interval: number,
): bigint {
  const denominator = 12n * BigInt(Math.max(1, interval)) * 100n;
  const wholeVnd =
    (amountCents * OCCURRENCES_PER_YEAR[frequency] * 2n + denominator) / (denominator * 2n);
  return wholeVnd * 100n;
}

/** Active and not past its end date: the rule will still create transactions. */
export function isRuleLive(
  rule: Pick<BurdenRule, 'isActive' | 'endDate' | 'nextOccurrenceDate'>,
): boolean {
  return rule.isActive && (rule.endDate === null || rule.nextOccurrenceDate <= rule.endDate);
}

export interface RecurringBurden<T> {
  expenseMonthlyCents: bigint;
  incomeMonthlyCents: bigint;
  expenseByFrequency: Record<RecurringFrequency, { count: number; monthlyCents: bigint }>;
  /** Live rules, largest monthly equivalent first. */
  lines: Array<{ rule: T; monthlyCents: bigint }>;
}

export function summarizeRecurringBurden<T extends BurdenRule>(
  rules: readonly T[],
): RecurringBurden<T> {
  const lines = rules
    .filter(isRuleLive)
    .map((rule) => ({
      rule,
      monthlyCents: monthlyEquivalentCents(toCents(rule.amount), rule.frequency, rule.interval),
    }))
    .sort((a, b) =>
      a.monthlyCents === b.monthlyCents ? 0 : a.monthlyCents > b.monthlyCents ? -1 : 1,
    );
  const expenseByFrequency: RecurringBurden<T>['expenseByFrequency'] = {
    DAILY: { count: 0, monthlyCents: 0n },
    WEEKLY: { count: 0, monthlyCents: 0n },
    MONTHLY: { count: 0, monthlyCents: 0n },
    YEARLY: { count: 0, monthlyCents: 0n },
  };
  let expenseMonthlyCents = 0n;
  let incomeMonthlyCents = 0n;
  for (const { rule, monthlyCents } of lines) {
    if (rule.type === 'INCOME') {
      incomeMonthlyCents += monthlyCents;
      continue;
    }
    expenseMonthlyCents += monthlyCents;
    expenseByFrequency[rule.frequency].count += 1;
    expenseByFrequency[rule.frequency].monthlyCents += monthlyCents;
  }
  return { expenseMonthlyCents, incomeMonthlyCents, expenseByFrequency, lines };
}

/**
 * Occurrence dates in [fromDate, toDate] that are still pending: never before the rule's next
 * occurrence (earlier ones were already generated) and never after its end date.
 */
export function upcomingOccurrenceDates(
  rule: ScheduleRule,
  fromDate: string,
  toDate: string,
): string[] {
  const first = rule.nextOccurrenceDate > fromDate ? rule.nextOccurrenceDate : fromDate;
  const last = rule.endDate !== null && rule.endDate < toDate ? rule.endDate : toDate;
  const dates: string[] = [];
  let { date, index } = firstOccurrenceOnOrAfter(
    rule.startDate,
    rule.frequency,
    rule.interval,
    first,
  );
  while (date <= last) {
    dates.push(date);
    index += 1;
    date = occurrenceDateAt(rule.startDate, rule.frequency, rule.interval, index);
  }
  return dates;
}
