import { tr } from '@/lib/i18n';
import {
  TRANSACTION_SORTS,
  TRANSACTION_TYPES,
  type TransactionSort,
  type TransactionType,
} from '@finmate/contracts';
import { TRANSACTIONS_PAGE_SIZE, type TransactionListParams } from './api';
import { isValidDateKey } from './format';

/**
 * URL-synced filters for `/transactions`. The URL is the source of truth
 * (bookmarkable, refresh-safe); malformed params fall back to defaults instead
 * of producing a 422 from the API.
 */

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WHOLE_VND_DIGITS = /^[1-9]\d{0,11}$/;

export const DATE_PRESETS = [
  'this_month',
  'last_month',
  'last_3_months',
  'this_year',
  'all',
  'custom',
] as const;
export type DatePreset = (typeof DATE_PRESETS)[number];

export const DATE_PRESET_LABELS: Record<DatePreset, string> = {
  this_month: tr('Tháng này'),
  last_month: tr('Tháng trước'),
  last_3_months: tr('3 tháng gần nhất'),
  this_year: tr('Năm nay'),
  all: tr('Tất cả thời gian'),
  custom: tr('Tùy chỉnh'),
};

export interface TransactionFilters {
  q: string;
  period: DatePreset;
  /** Only used when `period === 'custom'`. */
  from: string;
  to: string;
  type: TransactionType | '';
  categoryId: string;
  accountId: string;
  /** Whole-VND digits (MoneyInput format). */
  minAmount: string;
  maxAmount: string;
  sort: TransactionSort;
  page: number;
}

function oneOf<T extends string>(values: readonly T[], raw: string): T | undefined {
  return values.find((value) => value === raw);
}

export function parseTransactionFilters(params: URLSearchParams): TransactionFilters {
  const get = (key: string) => params.get(key)?.trim() ?? '';
  const page = Number(get('page'));
  return {
    q: get('q').slice(0, 200),
    period: oneOf(DATE_PRESETS, get('period')) ?? 'this_month',
    from: isValidDateKey(get('from')) ? get('from') : '',
    to: isValidDateKey(get('to')) ? get('to') : '',
    type: oneOf(TRANSACTION_TYPES, get('type')) ?? '',
    categoryId: UUID_PATTERN.test(get('categoryId')) ? get('categoryId') : '',
    accountId: UUID_PATTERN.test(get('accountId')) ? get('accountId') : '',
    minAmount: WHOLE_VND_DIGITS.test(get('minAmount')) ? get('minAmount') : '',
    maxAmount: WHOLE_VND_DIGITS.test(get('maxAmount')) ? get('maxAmount') : '',
    sort: oneOf(TRANSACTION_SORTS, get('sort')) ?? 'date_desc',
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function shiftMonth(year: number, month: number, delta: number): [number, number] {
  const index = year * 12 + (month - 1) + delta;
  return [Math.floor(index / 12), (index % 12) + 1];
}

function monthStart(year: number, month: number): string {
  return `${year}-${pad2(month)}-01`;
}

function monthEnd(year: number, month: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad2(month)}-${pad2(lastDay)}`;
}

/** Inclusive `from`/`to` date keys for a preset, relative to `today` (YYYY-MM-DD, user timezone). */
export function periodRange(
  filters: Pick<TransactionFilters, 'period' | 'from' | 'to'>,
  today: string,
): { from?: string; to?: string } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  switch (filters.period) {
    case 'this_month':
      return { from: monthStart(year, month), to: monthEnd(year, month) };
    case 'last_month': {
      const [y, m] = shiftMonth(year, month, -1);
      return { from: monthStart(y, m), to: monthEnd(y, m) };
    }
    case 'last_3_months': {
      const [y, m] = shiftMonth(year, month, -2);
      return { from: monthStart(y, m), to: monthEnd(year, month) };
    }
    case 'this_year':
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    case 'all':
      return {};
    case 'custom':
      return { from: filters.from || undefined, to: filters.to || undefined };
  }
}

/** API query for `GET /transactions`; search is only sent once it meets the API's 2-char minimum. */
export function toListParams(filters: TransactionFilters, today: string): TransactionListParams {
  return {
    page: filters.page,
    pageSize: TRANSACTIONS_PAGE_SIZE,
    sort: filters.sort,
    search: filters.q.length >= 2 ? filters.q : undefined,
    ...periodRange(filters, today),
    type: filters.type || undefined,
    categoryId: filters.categoryId || undefined,
    accountId: filters.accountId || undefined,
    minAmount: filters.minAmount || undefined,
    maxAmount: filters.maxAmount || undefined,
  };
}
