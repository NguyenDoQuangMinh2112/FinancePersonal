import { formatVndMoney } from '@/features/transactions/format';

/** "-1.00" → true; "-0.00" / "0.00" / positives → false (string check, no float math). */
export function isNegativeMoney(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.startsWith('-') && /[1-9]/.test(trimmed);
}

export function isZeroMoney(value: string): boolean {
  return !/[1-9]/.test(value);
}

/** Net cash flow colour: surplus success, deficit danger, zero neutral. */
export function signedMoneyTone(value: string): string {
  if (isZeroMoney(value)) return 'text-navy-950';
  return isNegativeMoney(value) ? 'text-danger-text' : 'text-success-text';
}

/** Progress-bar fill per server budget status. */
export function budgetBarClass(status: string): string {
  if (status === 'OVER') return 'bg-danger';
  return status === 'WARNING' ? 'bg-warning' : 'bg-success';
}

export function formatSignedMoney(value: string): string {
  return isNegativeMoney(value) || isZeroMoney(value)
    ? formatVndMoney(value)
    : `+${formatVndMoney(value)}`;
}
