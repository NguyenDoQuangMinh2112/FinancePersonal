import { tr } from '@/lib/i18n';
const decimalFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

/** Compact VND label for tight calendar cells, e.g. 66700 → "66,7k", 2000000 → "2tr". */
export function formatCompactVnd(amount: number): string {
  const value = Math.round(amount);
  const sign = value < 0 ? '-' : '';
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000) {
    const millions = absolute / 1_000_000;
    return `${sign}${tr('{0}tr', decimalFormatter.format(millions))}`;
  }
  if (absolute >= 1_000) {
    const thousands = absolute / 1_000;
    return `${sign}${decimalFormatter.format(thousands)}k`;
  }
  return tr('{0}{1}đ', sign, absolute);
}

/** Formats a YYYY-MM-DD key as dd/mm/yyyy without timezone conversion. */
export function formatDateViShort(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  if (!year || !month || !day) return isoDate;
  return `${day}/${month}/${year}`;
}

export function formatMonthTitle(year: number, month: number): string {
  return tr('Tháng {0} năm {1}', month, year);
}
