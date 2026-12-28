import { DATE_LOCALE, tr } from '@/lib/i18n';
import type { TransactionSort, TransactionType } from '@finmate/contracts';

/**
 * Pure display/parsing helpers for the transactions feature. Money strings stay
 * decimal strings/BigInt cents (never JS floats) so formatting and refund
 * comparisons cannot drift on large VND amounts.
 */

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  INCOME: tr('Thu nhập'),
  EXPENSE: tr('Chi tiêu'),
  REFUND: tr('Hoàn tiền'),
};

/** Amount text colour by money direction; a refund is money coming back in (DESIGN.md). */
export const AMOUNT_TONE: Record<TransactionType, string> = {
  INCOME: 'text-income',
  EXPENSE: 'text-expense',
  REFUND: 'text-income',
};

export const TRANSACTION_SORT_LABELS: Record<TransactionSort, string> = {
  date_desc: tr('Mới nhất trước'),
  date_asc: tr('Cũ nhất trước'),
  amount_desc: tr('Số tiền giảm dần'),
  amount_asc: tr('Số tiền tăng dần'),
};

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  CASH: tr('Tiền mặt'),
  BANK: tr('Ngân hàng'),
  E_WALLET: tr('Ví điện tử'),
  SAVINGS: tr('Tiết kiệm'),
};

const vndFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const MONEY_STRING_PATTERN = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Formats a decimal money string (e.g. "5000000.00", "-250000") as Vietnamese
 * VND ("5.000.000đ", "-250.000đ") using only string + BigInt operations.
 * A missing value reads "Chưa có".
 */
export function formatVndMoney(value: string | null | undefined): string {
  if (value === null || value === undefined || value.trim() === '') return tr('Chưa có');
  const match = MONEY_STRING_PATTERN.exec(value.trim());
  if (!match) return value;
  const [, sign = '', whole = '0', fraction = ''] = match;
  const frac = fraction.padEnd(2, '0');
  const wholeFormatted = vndFormatter.format(BigInt(whole));
  const isZero = /^0+$/.test(whole) && frac === '00';
  const prefix = sign === '-' && !isZero ? '-' : '';
  return tr('{0}{1}{2}đ', prefix, wholeFormatted, frac !== '00' ? `,${frac}` : '');
}

/**
 * Parses a money string into integer cents (BigInt). Returns null for malformed
 * input. Safe for comparisons such as refund amount <= remainingRefundable.
 */
export function parseMoneyToCents(value: string | null | undefined): bigint | null {
  if (value === null || value === undefined) return null;
  const match = MONEY_STRING_PATTERN.exec(value.trim());
  if (!match) return null;
  const [, sign = '', whole = '0', fraction = ''] = match;
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  const signed = sign === '-' && cents !== 0n ? -cents : cents;
  return signed;
}

/** Whole-VND digits for `MoneyInput` from a money string, e.g. "5000000.00" → "5000000". */
export function moneyToWholeDigits(value: string): string {
  const whole = value.split('.')[0]?.replace(/\D/g, '') ?? '';
  const normalized = whole.replace(/^0+(?=\d)/, '');
  return normalized === '0' ? '' : normalized;
}

/** Converts raw `MoneyInput` digits ("5000000") into a decimal API money input ("5000000.00"). */
export function digitsToMoneyInput(digits: string): string {
  if (!digits) return '';
  return `${digits}.00`;
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Strict `YYYY-MM-DD` validator (rejects impossible dates like 2026-02-30). */
export function isValidDateKey(value: string): boolean {
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Local calendar date as `YYYY-MM-DD` (used as default for date inputs). */
export function todayDateKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

/** `2026-12-20` → `20/12/2026`; invalid input is returned unchanged. */
export function formatDateDisplay(dateKey: string): string {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) return dateKey;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

const dateTimeFormatter = new Intl.DateTimeFormat(DATE_LOCALE, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Formats an ISO timestamp as a short Vietnamese date-time; invalid input is returned unchanged. */
export function formatDateTimeDisplay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return dateTimeFormatter.format(date);
}

/** Signed display prefix for a transaction type ("+" income/refund, "-" expense). */
export function amountSignPrefix(type: TransactionType): string {
  return type === 'EXPENSE' ? '-' : '+';
}

/** Formats a transaction amount with its type sign, e.g. "-5.000.000đ". */
export function formatSignedTransactionAmount(type: TransactionType, amount: string): string {
  const normalized = amount.trim();
  if (normalized.startsWith('-')) {
    return `${type === 'EXPENSE' ? '-' : '+'}${formatVndMoney(normalized.slice(1))}`;
  }
  return `${amountSignPrefix(type)}${formatVndMoney(normalized)}`;
}

/** True when a money string represents an amount strictly greater than zero. */
export function isPositiveMoney(value: string | null | undefined): boolean {
  const cents = parseMoneyToCents(value);
  return cents !== null && cents > 0n;
}
