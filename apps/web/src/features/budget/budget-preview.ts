import { daysInMonth } from '@finmate/contracts';

/**
 * Monthly limit spread evenly over the days of the month, in whole VND. Rounded down so spending
 * this much every day stays within the limit. Null when the amount is not a positive whole number.
 */
export function plannedPerDay(amountDigits: string, year: number, month: number): string | null {
  const days = daysInMonth(year, month);
  if (days === 0 || !/^\d+$/.test(amountDigits) || /^0+$/.test(amountDigits)) return null;
  return (BigInt(amountDigits) / BigInt(days)).toString();
}
