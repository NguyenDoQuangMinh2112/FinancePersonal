import { tr } from '@/lib/i18n';
import type { BudgetStatus } from '@finmate/contracts';
import { toLocalDateKey } from './daily-budget';

export const MIN_BUDGET_YEAR = 2000;
export const MAX_BUDGET_YEAR = 2100;

export interface BudgetPeriod {
  year: number;
  month: number;
}

/** Status badge copy from docs/DESIGN_SYSTEM.md §9.6. */
export const BUDGET_STATUS_LABELS: Record<BudgetStatus, string> = {
  OK: tr('Ổn'),
  WARNING: tr('Gần giới hạn'),
  OVER: tr('Vượt'),
};

const moneyIntegerFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

/**
 * Formats an API decimal money string ("3000000.00", "-200000.00") for display
 * without floating-point arithmetic: the integer part is grouped with
 * Intl.NumberFormat via BigInt, and only a non-zero fractional part is kept.
 */
export function formatMoneyDisplay(value: string): string {
  const trimmed = value.trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) return trimmed ? tr('{0}đ', trimmed) : '-';

  const sign = match[1] ?? '';
  const whole = match[2] ?? '0';
  const fraction = match[3] ?? '';
  const grouped = moneyIntegerFormatter.format(BigInt(whole));
  const fractionTrimmed = fraction.replace(/0+$/, '');
  const isZero = /^0+$/.test(whole) && fractionTrimmed === '';
  const decimalSuffix = fractionTrimmed ? `,${fractionTrimmed}` : '';
  return tr('{0}{1}{2}đ', sign === '-' && !isZero ? '-' : '', grouped, decimalSuffix);
}

/** Formats an API percentage string ("83.3", "120.0") as "83,3%" / "120%". */
export function formatPercentDisplay(value: string | null | undefined): string {
  if (value === null || value === undefined) return '-';
  const trimmed = value.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return '-';
  const [whole = '0', fraction = ''] = trimmed.split('.');
  const fractionTrimmed = fraction.replace(/0+$/, '');
  return fractionTrimmed ? `${whole},${fractionTrimmed}%` : `${whole}%`;
}

/**
 * Converts a percentage string into a 0–100 number for progress-bar widths and
 * aria-valuenow only (never used for money math).
 */
export function clampPercent(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(100, Math.max(0, parsed));
}

/** Converts a positive API decimal money string ("3000000.00") to MoneyInput digits ("3000000"). */
export function moneyStringToDigits(value: string): string {
  const whole = value.trim().split('.')[0] ?? '';
  const digits = whole
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
    .slice(0, 16);
  return digits;
}

/** Converts raw whole-VND digits ("3000000") to the canonical API money string ("3000000.00"). */
export function digitsToMoneyString(digits: string): string {
  const normalized = digits
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
    .slice(0, 16);
  return `${normalized || '0'}.00`;
}

export function isValidBudgetYear(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_BUDGET_YEAR && year <= MAX_BUDGET_YEAR;
}

export function isValidBudgetMonth(month: number): boolean {
  return Number.isInteger(month) && month >= 1 && month <= 12;
}

export function clampBudgetPeriod(year: number, month: number): BudgetPeriod {
  const safeYear = isValidBudgetYear(year)
    ? year
    : Math.min(MAX_BUDGET_YEAR, Math.max(MIN_BUDGET_YEAR, Math.trunc(year) || MIN_BUDGET_YEAR));
  const safeMonth = isValidBudgetMonth(month)
    ? month
    : Math.min(12, Math.max(1, Math.trunc(month) || 1));
  return { year: safeYear, month: safeMonth };
}

/** Current local calendar year/month derived from the local date key. */
export function currentBudgetPeriod(now: Date = new Date()): BudgetPeriod {
  const [yearPart, monthPart] = toLocalDateKey(now).split('-').map(Number);
  const fallbackYear = now.getFullYear();
  const fallbackMonth = now.getMonth() + 1;
  return clampBudgetPeriod(yearPart ?? fallbackYear, monthPart ?? fallbackMonth);
}

/** Reads `year` / `month` query params, falling back to the current local period. */
export function parseBudgetPeriodFromParams(
  searchParams: URLSearchParams,
  now: Date = new Date(),
): BudgetPeriod {
  const fallback = currentBudgetPeriod(now);
  const rawYear = searchParams.get('year');
  const rawMonth = searchParams.get('month');
  const parsedYear = rawYear === null || rawYear.trim() === '' ? NaN : Number(rawYear);
  const parsedMonth = rawMonth === null || rawMonth.trim() === '' ? NaN : Number(rawMonth);
  return {
    year: isValidBudgetYear(parsedYear) ? parsedYear : fallback.year,
    month: isValidBudgetMonth(parsedMonth) ? parsedMonth : fallback.month,
  };
}

export function previousBudgetPeriod(period: BudgetPeriod): BudgetPeriod | null {
  if (period.year === MIN_BUDGET_YEAR && period.month === 1) return null;
  if (period.month === 1) return { year: period.year - 1, month: 12 };
  return { year: period.year, month: period.month - 1 };
}

export function nextBudgetPeriod(period: BudgetPeriod): BudgetPeriod | null {
  if (period.year === MAX_BUDGET_YEAR && period.month === 12) return null;
  if (period.month === 12) return { year: period.year + 1, month: 1 };
  return { year: period.year, month: period.month + 1 };
}
