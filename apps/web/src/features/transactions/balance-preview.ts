import type { TransactionType } from '@finmate/contracts';
import { parseMoneyToCents } from './format';

/**
 * "Sau khi lưu" balance previews for the transaction, transfer and account forms. Mirrors
 * apps/api/src/common/account-balance.service.ts (balance = opening + income + refunds
 * − expenses + transfers in − transfers out) in BigInt cents; the server stays authoritative.
 */

/** +1 when the type puts money into the account, -1 when it takes money out (transactions.service.ts `create`). */
export function balanceDirection(type: TransactionType): 1 | -1 {
  return type === 'EXPENSE' ? -1 : 1;
}

/**
 * The balance once `amount` replaces `previousAmount` (0 when creating) in `direction`, as a
 * money string; null when a value is not a money string or the balance would not change.
 */
export function balanceAfter(
  balance: string,
  direction: 1 | -1,
  amount: string,
  previousAmount = '0',
): string | null {
  const current = parseMoneyToCents(balance);
  const next = parseMoneyToCents(amount);
  const previous = parseMoneyToCents(previousAmount);
  if (current === null || next === null || previous === null || next === previous) return null;
  const cents = current + BigInt(direction) * (next - previous);
  const abs = cents < 0n ? -cents : cents;
  return `${cents < 0n ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
}
