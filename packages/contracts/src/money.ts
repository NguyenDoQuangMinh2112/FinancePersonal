import { z } from 'zod';

/** Maximum integer digits for NUMERIC(18,2). */
export const MONEY_MAX_INTEGER_DIGITS = 16;

/** Number of decimal places for all money values. */
export const MONEY_DECIMALS = 2;

/**
 * Request-side money format: up to 2 decimals, optional leading minus, no leading zeros
 * (except "0"), no plus sign, no exponent, no thousands separators.
 */
export const MONEY_INPUT_PATTERN = /^-?(0|[1-9]\d{0,15})(\.\d{1,2})?$/;

/** Canonical transport/response money format: always exactly 2 decimals. */
export const MONEY_PATTERN = /^-?(0|[1-9]\d{0,15})\.\d{2}$/;

export const MONEY_ZERO = '0.00';

/**
 * Normalizes a valid money input string ("5000000", "5000000.5", "5000000.00") to the
 * canonical 2-decimal transport format ("5000000.00") using string operations only.
 */
export function normalizeMoneyInput(value: string): string {
  if (!MONEY_INPUT_PATTERN.test(value)) {
    throw new Error('Invalid money input');
  }
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const dot = unsigned.indexOf('.');
  const whole = dot === -1 ? unsigned : unsigned.slice(0, dot);
  const fraction = dot === -1 ? '' : unsigned.slice(dot + 1);
  const decimals = fraction.padEnd(MONEY_DECIMALS, '0');
  const isZero = whole === '0' && /^0+$/.test(decimals);
  return `${negative && !isZero ? '-' : ''}${whole}.${decimals}`;
}

/** Canonical signed money string with exactly 2 decimals (e.g. "5000000.00", "-1200.50"). */
export const moneySchema = z
  .string()
  .regex(MONEY_PATTERN, 'Expected a decimal money string with exactly 2 decimals')
  .refine((value) => value !== '-0.00', 'Negative zero is not a canonical money string');

/** Canonical money string that is zero or positive. */
export const nonNegativeMoneySchema = moneySchema.refine(
  (value) => !value.startsWith('-'),
  'Expected a non-negative money amount',
);

/** Canonical money string strictly greater than zero. */
export const positiveMoneySchema = nonNegativeMoneySchema.refine(
  (value) => !/^0+\.00$/.test(value),
  'Expected a positive money amount',
);

const ZERO_INPUT_PATTERN = /^0+(\.0{1,2})?$/;

/** Accepts a money string with 0-2 decimals and normalizes it to canonical 2-decimal form. */
export const moneyInputSchema = z
  .string()
  .regex(MONEY_INPUT_PATTERN, 'Expected a money amount with up to 2 decimals')
  .transform(normalizeMoneyInput);

/** Accepts a money input that must be greater than zero after normalization. */
export const positiveMoneyInputSchema = z
  .string()
  .regex(MONEY_INPUT_PATTERN, 'Expected a money amount with up to 2 decimals')
  .refine(
    (value) => !value.startsWith('-') && !ZERO_INPUT_PATTERN.test(value),
    'Expected a positive money amount',
  )
  .transform(normalizeMoneyInput);

/** Accepts a money input that must be zero or greater after normalization. */
export const nonNegativeMoneyInputSchema = z
  .string()
  .regex(MONEY_INPUT_PATTERN, 'Expected a money amount with up to 2 decimals')
  .refine((value) => !value.startsWith('-'), 'Expected a non-negative money amount')
  .transform(normalizeMoneyInput);

export type Money = z.infer<typeof moneySchema>;
