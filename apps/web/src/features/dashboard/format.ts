import { DATE_LOCALE, tr } from '@/lib/i18n';
const vndFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

/** Formats a whole VND amount for display, e.g. 32500000 → "32.500.000đ". */
export function formatVnd(amount: number): string {
  return tr('{0}đ', vndFormatter.format(amount));
}

/**
 * Compact millions format used by charts and axis-adjacent labels, e.g.
 * 26200000 → "26.2tr", -5000000 → "−5.0tr", 6300000 (with sign) → "+6.3tr".
 */
export function formatMillions(amount: number, options?: { sign?: boolean }): string {
  const value = amount / 1_000_000;
  const absolute = Math.abs(value).toFixed(1);
  const prefix = value < 0 ? '−' : options?.sign && value > 0 ? '+' : '';
  return `${prefix}${tr('{0}tr', absolute)}`;
}

/**
 * Formats a date-only `YYYY-MM-DD` string as a long Vietnamese date with weekday,
 * e.g. "Thứ Ba, 15 tháng 12, 2026", using UTC so the day never shifts.
 */
export function formatLongDateVi(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  const date = new Date(Date.UTC(year, month - 1, day));
  const formatted = new Intl.DateTimeFormat(DATE_LOCALE, {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}
