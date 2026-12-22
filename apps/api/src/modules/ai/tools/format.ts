import { centsToMoney, toCents } from '../../../common/money';

const vndFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

function formatWholeVnd(whole: bigint): string {
  const negative = whole < 0n;
  const absolute = negative ? -whole : whole;
  return `${negative ? '-' : ''}${vndFormatter.format(absolute)}đ`;
}

/** Formats a canonical money string (e.g. "450000.00") as Vietnamese VND ("450.000đ"). */
export function formatVndMoney(value: string | null | undefined): string {
  if (value === null || value === undefined) return '0đ';
  let cents: bigint;
  try {
    cents = toCents(value);
  } catch {
    return '0đ';
  }
  return formatWholeVnd(cents >= 0n ? cents / 100n : -((-cents + 99n) / 100n));
}

/** Formats a whole VND number ("450000" → "450.000đ"). */
export function formatVndNumber(amount: number | bigint): string {
  if (typeof amount === 'bigint') return formatWholeVnd(amount);
  return formatWholeVnd(BigInt(Math.round(amount)));
}

/** Formats a signed delta money string with an explicit +/- prefix. */
export function formatSignedVndMoney(value: string): string {
  const cents = toCents(value);
  if (cents > 0n) return `+${formatVndMoney(value)}`;
  return formatVndMoney(value);
}

/** Formats a canonical money string as a whole VND number for Recharts data points. */
export function toWholeVndNumber(value: string | null | undefined): number {
  if (!value) return 0;
  const cents = toCents(value);
  return Math.round(Number(cents) / 100);
}

/** Converts a whole VND number input into canonical 2-decimal money string. */
export function wholeVndToMoney(amount: number): string {
  return centsToMoney(BigInt(Math.round(amount)) * 100n);
}

export function formatDateVi(dateOnly: string): string {
  const [year, month, day] = dateOnly.split('-');
  if (!year || !month || !day) return dateOnly;
  return `${day}/${month}/${year}`;
}

export function formatTimestampVi(iso: string, timezone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hourCycle: 'h23',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function formatPercentValue(value: string | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${value}%`;
}

/** Accent-insensitive lowercase used to match category/account names suggested by the LLM. */
export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}
