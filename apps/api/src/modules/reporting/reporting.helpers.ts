import type { BudgetDto, DashboardDto } from '@finmate/contracts';
import { daysInMonth } from '../../common/finance';

/** Reporting presentation/formatting helpers shared by dashboard, reports and exports. */

export function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

export function monthBoundsDateOnly(year: number, month: number): { from: string; to: string } {
  const ym = `${year.toString().padStart(4, '0')}-${pad2(month)}`;
  return { from: `${ym}-01`, to: `${ym}-${pad2(daysInMonth(year, month))}` };
}

export function yearBoundsDateOnly(year: number): { from: string; to: string } {
  const y = year.toString().padStart(4, '0');
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

/** Formats integer cents as a display VND string, e.g. `1,600,000 ₫`. */
export function formatVndDisplay(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  const whole = (absolute / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = absolute % 100n;
  const fractionPart = fraction === 0n ? '' : `.${fraction.toString().padStart(2, '0')}`;
  return `${negative ? '-' : ''}${whole}${fractionPart} ₫`;
}

export function toBudgetRow(budget: BudgetDto): DashboardDto['budgets'][number] {
  return {
    id: budget.id,
    planned: budget.totals.planned,
    actual: budget.totals.actual,
    remaining: budget.totals.remaining,
    utilizationPercent: budget.totals.utilizationPercent,
    status: budget.totals.status,
  };
}

export function sortBudgetRows(
  rows: DashboardDto['budgets'],
): DashboardDto['budgets'] {
  return [...rows].sort((a, b) => {
    const aPct = a.utilizationPercent === null ? -1 : Number(a.utilizationPercent);
    const bPct = b.utilizationPercent === null ? -1 : Number(b.utilizationPercent);
    if (aPct !== bPct) return bPct - aPct;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function budgetRowTotals(
  row: DashboardDto['budgets'][number],
): {
  planned: string;
  actual: string;
  remaining: string;
  utilizationPercent: string | null;
  status: string;
} {
  return {
    planned: row.planned,
    actual: row.actual,
    remaining: row.remaining,
    utilizationPercent: row.utilizationPercent,
    status: row.status,
  };
}

/** Day of year, 1-based (Jan 1 = 1). */
export function dayOfYear(year: number, month: number, day: number): number {
  const start = Date.UTC(year, 0, 1);
  const current = Date.UTC(year, month - 1, day);
  return Math.round((current - start) / 86_400_000) + 1;
}

export function monthKey(year: number, month: number): string {
  return `${year.toString().padStart(4, '0')}-${pad2(month)}`;
}
