import { formatVndMoney } from '@/features/transactions/format';
import { formatMonthLabel, type AdjustmentRow } from './forecast-form';

/**
 * "Xem trước" copy for forecast inputs, shown before the user runs the forecast. It mirrors
 * the server engine (apps/api/src/domain/forecast/forecast.ts): the baseline repeats in every
 * horizon month, and an adjustment adds its amount to every month from startMonth to endMonth
 * inclusive (only startMonth when endMonth is empty). Whole VND, BigInt only.
 */

const vnd = (value: bigint) => formatVndMoney(value.toString());
const WHOLE_VND = /^\d+$/;

/** Months an adjustment covers; null when endMonth is before startMonth (a validation error). */
export function adjustmentMonthCount(startMonth: string, endMonth: string): number | null {
  if (!endMonth || endMonth === startMonth) return 1;
  if (endMonth < startMonth) return null;
  const [startYear = 0, startIndex = 0] = startMonth.split('-').map(Number);
  const [endYear = 0, endIndex = 0] = endMonth.split('-').map(Number);
  return (endYear - startYear) * 12 + (endIndex - startIndex) + 1;
}

/** e.g. "Chi thêm 3.000.000đ × 6 tháng = 18.000.000đ (Tháng 3/2027 – Tháng 8/2027)." */
export function describeAdjustment(
  row: Pick<AdjustmentRow, 'direction' | 'amountDigits' | 'startMonth' | 'endMonth'>,
): string | null {
  const months = adjustmentMonthCount(row.startMonth, row.endMonth);
  if (months === null || !WHOLE_VND.test(row.amountDigits)) return null;
  const amount = BigInt(row.amountDigits);
  if (amount === 0n) return null;
  const verb = row.direction === 'INCOME' ? 'Thu thêm' : 'Chi thêm';
  if (months === 1) {
    return `${verb} ${vnd(amount)} một lần vào ${formatMonthLabel(row.startMonth)}.`;
  }
  return `${verb} ${vnd(amount)} × ${months} tháng = ${vnd(amount * BigInt(months))} (${formatMonthLabel(row.startMonth)} – ${formatMonthLabel(row.endMonth)}).`;
}

/** Monthly surplus/shortfall of a custom baseline and its total over the horizon. */
export function describeCustomBaseline(
  incomeDigits: string,
  expensesDigits: string,
  horizonMonths: number,
): string | null {
  if (!WHOLE_VND.test(incomeDigits) || !WHOLE_VND.test(expensesDigits)) return null;
  const monthly = BigInt(incomeDigits) - BigInt(expensesDigits);
  const scope = '(chưa tính mua sắm, sự kiện và điều chỉnh).';
  if (monthly === 0n) return `Thu nhập vừa đủ cho chi tiêu mỗi tháng ${scope}`;
  const word = monthly > 0n ? 'dư' : 'thiếu';
  const perMonth = monthly > 0n ? monthly : -monthly;
  return `Mỗi tháng ${word} ${vnd(perMonth)}, tức ${word} ${vnd(perMonth * BigInt(horizonMonths))} sau ${horizonMonths} tháng ${scope}`;
}
