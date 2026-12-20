import type { Prisma } from '@prisma/client';
import { normalizeMoneyInput } from '@finmate/contracts';

export type MoneyLike = Prisma.Decimal | string | number | null | undefined;

/** Converts any canonical/decimal money value to integer cents (BigInt). */
export function toCents(value: MoneyLike): bigint {
  if (value === null || value === undefined) return 0n;
  return canonicalStringToCents(
    typeof value === 'string'
      ? normalizeMoneyInput(value)
      : typeof value === 'number'
        ? normalizeMoneyInput(value.toFixed(2))
        : normalizeMoneyInput(value.toFixed(2)),
  );
}

/** Converts an already-canonical or raw money input string to cents. */
export function moneyStringToCents(value: string): bigint {
  return canonicalStringToCents(normalizeMoneyInput(value));
}

function canonicalStringToCents(canonical: string): bigint {
  const negative = canonical.startsWith('-');
  const unsigned = negative ? canonical.slice(1) : canonical;
  const [whole, fraction] = unsigned.split('.');
  const cents = BigInt(whole ?? '0') * 100n + BigInt(fraction ?? '00');
  return negative ? -cents : cents;
}

/** Formats integer cents as a canonical 2-decimal money string. */
export function centsToMoney(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

/** Formats a Prisma Decimal to the canonical 2-decimal transport format. */
export function decimalToMoney(value: Prisma.Decimal | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return centsToMoney(toCents(value));
}

export function decimalToMoneyRequired(value: Prisma.Decimal): string {
  return centsToMoney(toCents(value));
}

export function sumCents(values: Iterable<bigint>): bigint {
  let total = 0n;
  for (const value of values) total += value;
  return total;
}

/**
 * Percent value with one decimal (HALF_UP), e.g. 94.0 — returns null when the
 * denominator is zero.
 */
export function percentOneDecimal(numerator: bigint, denominator: bigint): string | null {
  if (denominator === 0n) return null;
  const negative = numerator < 0n !== denominator < 0n;
  const num = numerator < 0n ? -numerator : numerator;
  const den = denominator < 0n ? -denominator : denominator;
  const tenths = (num * 1000n + den / 2n) / den;
  const whole = tenths / 10n;
  const fraction = tenths % 10n;
  return `${negative && tenths !== 0n ? '-' : ''}${whole}.${fraction}`;
}

export function maxMoney(a: string, b: string): string {
  return toCents(a) >= toCents(b) ? a : b;
}
