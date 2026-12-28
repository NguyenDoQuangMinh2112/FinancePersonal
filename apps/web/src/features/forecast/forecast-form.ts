import { tr } from '@/lib/i18n';
import {
  forecastSimulateSchema,
  type ForecastAdjustmentDirection,
  type ForecastBaselineMode,
  type ForecastSimulateInput,
} from '@finmate/contracts';
import { digitsToMoneyInput } from '@/features/transactions/format';

export const HORIZON_OPTIONS = [6, 12, 24] as const;
export const MAX_ADJUSTMENTS = 20;

export interface AdjustmentRow {
  key: number;
  label: string;
  direction: ForecastAdjustmentDirection;
  /** Whole-VND digits from `MoneyInput`. */
  amountDigits: string;
  startMonth: string;
  /** Empty = one-time adjustment (API `endMonth: null`). */
  endMonth: string;
}

/** Raw assumptions as typed; money fields hold whole-VND digits, empty = not provided. */
export interface ForecastForm {
  horizonMonths: number;
  baselineMode: ForecastBaselineMode;
  customIncomeDigits: string;
  customExpensesDigits: string;
  /** Empty = let the server derive the current liquid balance. */
  openingDigits: string;
  bufferDigits: string;
  includePlannedShopping: boolean;
  includePlannedEvents: boolean;
  adjustments: AdjustmentRow[];
}

export const DEFAULT_FORM: ForecastForm = {
  horizonMonths: 12,
  baselineMode: 'TRAILING_3_MONTHS',
  customIncomeDigits: '',
  customExpensesDigits: '',
  openingDigits: '',
  bufferDigits: '',
  includePlannedShopping: true,
  includePlannedEvents: true,
  adjustments: [],
};

/** Field errors keyed by the API issue path, e.g. `adjustments.0.amount`. */
export type FieldErrors = Record<string, string>;

const FIELD_MESSAGES: Record<string, string> = {
  customMonthlyIncome: tr('Nhập thu nhập hằng tháng (nhập 0 nếu không có).'),
  customMonthlyExpenses: tr('Nhập chi tiêu hằng tháng (nhập 0 nếu không có).'),
  openingLiquidBalance: tr('Số dư đầu kỳ chưa hợp lệ.'),
  safetyBuffer: tr('Mức an toàn chưa hợp lệ.'),
  label: tr('Nhập tên điều chỉnh (tối đa 80 ký tự).'),
  amount: tr('Nhập số tiền lớn hơn 0đ.'),
  startMonth: tr('Chọn tháng bắt đầu trong khoảng dự báo.'),
  endMonth: tr('Tháng kết thúc phải trong khoảng dự báo, sau hoặc bằng tháng bắt đầu.'),
};

/** Maps client (Zod) or server (422 `issues[]`) paths to Vietnamese field messages. */
export function issuesToFieldErrors(issues: ReadonlyArray<{ path: string }>): FieldErrors {
  const errors: FieldErrors = {};
  for (const { path } of issues) {
    const field = path.split('.').pop() ?? path;
    errors[path] ??= FIELD_MESSAGES[field] ?? tr('Giá trị chưa hợp lệ.');
  }
  return errors;
}

/** Validates the form with the shared contract schema and returns the exact API body. */
export function toSimulateInput(
  form: ForecastForm,
): { ok: true; input: ForecastSimulateInput } | { ok: false; errors: FieldErrors } {
  const money = (digits: string) => (digits ? digitsToMoneyInput(digits) : null);
  const parsed = forecastSimulateSchema.safeParse({
    horizonMonths: form.horizonMonths,
    baselineMode: form.baselineMode,
    ...(form.baselineMode === 'CUSTOM'
      ? {
          customMonthlyIncome: money(form.customIncomeDigits),
          customMonthlyExpenses: money(form.customExpensesDigits),
        }
      : {}),
    ...(form.openingDigits ? { openingLiquidBalance: money(form.openingDigits) } : {}),
    safetyBuffer: money(form.bufferDigits) ?? '0.00',
    includePlannedShopping: form.includePlannedShopping,
    includePlannedEvents: form.includePlannedEvents,
    adjustments: form.adjustments.map((row) => ({
      label: row.label,
      direction: row.direction,
      amount: digitsToMoneyInput(row.amountDigits),
      startMonth: row.startMonth,
      endMonth: row.endMonth || null,
    })),
  });
  if (parsed.success) return { ok: true, input: parsed.data };
  return {
    ok: false,
    errors: issuesToFieldErrors(
      parsed.error.issues.map((issue) => ({ path: issue.path.map(String).join('.') })),
    ),
  };
}

/** `2026-12` + 1 → `2027-01`. */
export function addMonths(monthKey: string, delta: number): string {
  const [year = 0, month = 1] = monthKey.split('-').map(Number);
  const index = year * 12 + (month - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** The horizon starts the month after the user's local today (API §14). */
export function horizonMonthKeys(startMonth: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addMonths(startMonth, index));
}

/** `2027-01` → `Tháng 1/2027`. */
export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  return tr('Tháng {0}/{1}', Number(month), year);
}

export const ADJUSTMENT_PRESETS: ReadonlyArray<{
  label: string;
  direction: ForecastAdjustmentDirection;
  monthly: boolean;
}> = [
  { label: tr('Mua một món đồ'), direction: 'EXPENSE', monthly: false },
  { label: tr('Chuyến du lịch thêm'), direction: 'EXPENSE', monthly: false },
  { label: tr('Thay đổi thu nhập'), direction: 'INCOME', monthly: true },
  { label: tr('Tiết kiệm thêm mỗi tháng'), direction: 'EXPENSE', monthly: true },
];
