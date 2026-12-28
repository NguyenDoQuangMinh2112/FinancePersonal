import { tr } from '@/lib/i18n';
import type { CategoryKind, RecurringFrequency } from '@finmate/contracts';

/** Formats a date-only `YYYY-MM-DD` string as `DD/MM/YYYY`. */
export function formatDateOnlyVi(dateOnly: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly);
  if (!match) return dateOnly;
  const [, year = '', month = '', day = ''] = match;
  return `${day}/${month}/${year}`;
}

/** Current date as `YYYY-MM-DD` in the user's IANA timezone. */
export function todayDateOnly(timeZone = 'Asia/Ho_Chi_Minh'): string {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const year = parts.find((part) => part.type === 'year')?.value;
    const month = parts.find((part) => part.type === 'month')?.value;
    const day = parts.find((part) => part.type === 'day')?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // fall through to the runtime timezone
  }
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export const RECURRING_FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  DAILY: tr('Hàng ngày'),
  WEEKLY: tr('Hàng tuần'),
  MONTHLY: tr('Hàng tháng'),
  YEARLY: tr('Hàng năm'),
};

const RECURRING_FREQUENCY_UNITS: Record<RecurringFrequency, string> = {
  DAILY: tr('ngày'),
  WEEKLY: tr('tuần'),
  MONTHLY: tr('tháng'),
  YEARLY: tr('năm'),
};

/** Human-readable Vietnamese schedule, e.g. "Hàng tháng" or "Mỗi 2 tuần". */
export function formatRecurringSchedule(frequency: RecurringFrequency, interval: number): string {
  const base = RECURRING_FREQUENCY_LABELS[frequency];
  if (interval <= 1) return base;
  return tr('Mỗi {0} {1}', interval, RECURRING_FREQUENCY_UNITS[frequency]);
}

export function categoryKindLabel(kind: CategoryKind): string {
  return kind === 'INCOME' ? tr('Thu nhập') : tr('Chi tiêu');
}
