import type { BudgetItemDto } from '@finmate/contracts';
import { parseMoneyToCents } from '@/features/transactions/format';

/** Same as centsToMoney in apps/api/src/common/money.ts: integer cents → "1234.50". */
function centsToMoney(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  return `${negative ? '-' : ''}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, '0')}`;
}

/** Same as percentOneDecimal in apps/api/src/common/money.ts (one decimal, half up). */
export function percentOneDecimal(numerator: bigint, denominator: bigint): string | null {
  if (denominator === 0n) return null;
  const negative = numerator < 0n !== denominator < 0n;
  const num = numerator < 0n ? -numerator : numerator;
  const den = denominator < 0n ? -denominator : denominator;
  const tenths = (num * 1000n + den / 2n) / den;
  return `${negative && tenths !== 0n ? '-' : ''}${tenths / 10n}.${tenths % 10n}`;
}

function wholeVndToCents(amount: number): bigint | null {
  return Number.isSafeInteger(amount) && amount > 0 ? BigInt(amount) * 100n : null;
}

/**
 * Account balance once a new expense of `amount` (whole VND) is recorded. AccountDto.balance
 * already counts every non-deleted movement whatever its date, so the expense simply comes off it.
 */
export function balanceAfterExpense(balance: string, amount: number): string | null {
  const current = parseMoneyToCents(balance);
  const spent = wholeVndToCents(amount);
  return current === null || spent === null ? null : centsToMoney(current - spent);
}

export interface BudgetLineAfterPurchase {
  planned: string;
  actual: string;
  remaining: string;
  utilizationPercent: string | null;
}

/**
 * The category's budget line once the expense is counted. Mirrors the server
 * (apps/api/src/modules/budgets/budgets.service.ts): actual = net expense of the category in the
 * month of the transaction date, remaining = planned − actual, percent = percentOneDecimal.
 */
export function budgetLineAfterPurchase(
  line: Pick<BudgetItemDto, 'plannedAmount' | 'actualAmount'>,
  amount: number,
): BudgetLineAfterPurchase | null {
  const planned = parseMoneyToCents(line.plannedAmount);
  const actual = parseMoneyToCents(line.actualAmount);
  const spent = wholeVndToCents(amount);
  if (planned === null || actual === null || spent === null) return null;
  const after = actual + spent;
  return {
    planned: centsToMoney(planned),
    actual: centsToMoney(after),
    remaining: centsToMoney(planned - after),
    utilizationPercent: percentOneDecimal(after, planned),
  };
}
