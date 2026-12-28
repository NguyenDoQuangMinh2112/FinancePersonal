import { tr } from '@/lib/i18n';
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
  const verb = row.direction === 'INCOME' ? tr('Thu thêm') : tr('Chi thêm');
  if (months === 1) {
    return tr('{0} {1} một lần vào {2}.', verb, vnd(amount), formatMonthLabel(row.startMonth));
  }
  return tr(
    '{0} {1} × {2} tháng = {3} ({4} – {5}).',
    verb,
    vnd(amount),
    months,
    vnd(amount * BigInt(months)),
    formatMonthLabel(row.startMonth),
    formatMonthLabel(row.endMonth),
  );
}

/** Monthly surplus/shortfall of a custom baseline and its total over the horizon. */
export function describeCustomBaseline(
  incomeDigits: string,
  expensesDigits: string,
  horizonMonths: number,
): string | null {
  if (!WHOLE_VND.test(incomeDigits) || !WHOLE_VND.test(expensesDigits)) return null;
  const monthly = BigInt(incomeDigits) - BigInt(expensesDigits);
  const scope = tr('(chưa tính mua sắm, sự kiện và điều chỉnh).');
  if (monthly === 0n) return tr('Thu nhập vừa đủ cho chi tiêu mỗi tháng {0}', scope);
  const word = monthly > 0n ? tr('dư') : tr('thiếu');
  const perMonth = monthly > 0n ? monthly : -monthly;
  return tr(
    'Mỗi tháng {0} {1}, tức {2} {3} sau {4} tháng {5}',
    word,
    vnd(perMonth),
    word,
    vnd(perMonth * BigInt(horizonMonths)),
    horizonMonths,
    scope,
  );
}
