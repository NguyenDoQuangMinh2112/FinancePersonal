import { daysBetween, parseDateKey } from './goal-calculations';

/** `2027-12-31` → `31/12/2027`. Invalid input is returned unchanged. */
export function formatDateShortVi(dateKey: string): string {
  const parts = parseDateKey(dateKey);
  if (!parts) return dateKey;
  const day = String(parts.day).padStart(2, '0');
  const month = String(parts.month).padStart(2, '0');
  return `${day}/${month}/${parts.year}`;
}

/** Short Vietnamese deadline hint relative to today. */
export function formatDeadlineHint(deadline: string, today: string): string {
  const days = daysBetween(today, deadline);
  if (days < 0) return `Đã quá hạn ${Math.abs(days)} ngày`;
  if (days === 0) return 'Hạn hôm nay';
  if (days <= 60) return `Còn ${days} ngày`;
  return `Còn ${Math.ceil(days / 30)} tháng`;
}
