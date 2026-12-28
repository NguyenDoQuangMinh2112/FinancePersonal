import { tr } from '@/lib/i18n';
import type {
  CreateRecurringInput,
  RecurringFrequency,
  RecurringRuleDto,
  RecurringType,
  UpdateRecurringInput,
} from '@finmate/contracts';
import {
  digitsToMoneyInput,
  isValidDateKey,
  moneyToWholeDigits,
} from '@/features/transactions/format';

export interface RecurringFormValues {
  type: RecurringType;
  amountDigits: string;
  categoryId: string;
  accountId: string;
  description: string;
  notes: string;
  frequency: RecurringFrequency;
  interval: number;
  startDate: string;
  /** Empty string = no end date. */
  endDate: string;
}

export type RecurringFormErrors = Partial<Record<keyof RecurringFormValues, string>>;

export function initialRecurringForm(
  rule: RecurringRuleDto | null,
  today: string,
): RecurringFormValues {
  if (!rule) {
    return {
      type: 'EXPENSE',
      amountDigits: '',
      categoryId: '',
      accountId: '',
      description: '',
      notes: '',
      frequency: 'MONTHLY',
      interval: 1,
      startDate: today,
      endDate: '',
    };
  }
  return {
    type: rule.type,
    amountDigits: moneyToWholeDigits(rule.amount),
    categoryId: rule.category.id,
    accountId: rule.account.id,
    description: rule.description,
    notes: rule.notes ?? '',
    frequency: rule.frequency,
    interval: rule.interval,
    startDate: rule.startDate,
    endDate: rule.endDate ?? '',
  };
}

/** Client checks mirroring the API rules (create: start ≥ today; edit: a changed end date ≥ today). */
export function validateRecurringForm(
  values: RecurringFormValues,
  options: { today: string; rule: RecurringRuleDto | null },
): RecurringFormErrors {
  const { today, rule } = options;
  const errors: RecurringFormErrors = {};
  const description = values.description.trim();

  if (!values.amountDigits || /^0+$/.test(values.amountDigits)) {
    errors.amountDigits = tr('Nhập số tiền lớn hơn 0đ.');
  }
  if (!values.categoryId) errors.categoryId = tr('Chọn danh mục.');
  if (!values.accountId) errors.accountId = tr('Chọn tài khoản.');
  if (!description) errors.description = tr('Vui lòng nhập mô tả.');
  else if (description.length > 200) errors.description = tr('Mô tả tối đa 200 ký tự.');
  if (values.notes.length > 2000) errors.notes = tr('Ghi chú tối đa 2000 ký tự.');

  if (!isValidDateKey(values.startDate)) {
    errors.startDate = tr('Chọn ngày bắt đầu hợp lệ.');
  } else if (!rule && values.startDate < today) {
    errors.startDate = tr('Ngày bắt đầu phải từ hôm nay trở đi.');
  }

  if (values.endDate) {
    if (!isValidDateKey(values.endDate)) {
      errors.endDate = tr('Ngày kết thúc không hợp lệ.');
    } else if (values.endDate < values.startDate) {
      errors.endDate = tr('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
    } else if (values.endDate !== (rule?.endDate ?? '') && values.endDate < today) {
      errors.endDate = tr('Ngày kết thúc phải từ hôm nay trở đi.');
    }
  }
  return errors;
}

export function toCreateRecurringInput(values: RecurringFormValues): CreateRecurringInput {
  return {
    type: values.type,
    amount: digitsToMoneyInput(values.amountDigits),
    categoryId: values.categoryId,
    accountId: values.accountId,
    description: values.description.trim(),
    notes: values.notes.trim() || null,
    frequency: values.frequency,
    interval: values.interval,
    startDate: values.startDate,
    endDate: values.endDate || null,
  };
}

/**
 * Only changed fields are sent: the API rejects any frequency/interval/startDate
 * key (even an unchanged one) once the rule has generated occurrences.
 */
export function toUpdateRecurringInput(
  rule: RecurringRuleDto,
  values: RecurringFormValues,
): UpdateRecurringInput {
  const input: UpdateRecurringInput = {};
  if (values.amountDigits !== moneyToWholeDigits(rule.amount)) {
    input.amount = digitsToMoneyInput(values.amountDigits);
  }
  if (values.categoryId !== rule.category.id) input.categoryId = values.categoryId;
  if (values.accountId !== rule.account.id) input.accountId = values.accountId;
  const description = values.description.trim();
  if (description !== rule.description) input.description = description;
  const notes = values.notes.trim() || null;
  if (notes !== rule.notes) input.notes = notes;
  const endDate = values.endDate || null;
  if (endDate !== rule.endDate) input.endDate = endDate;
  if (values.frequency !== rule.frequency) input.frequency = values.frequency;
  if (values.interval !== rule.interval) input.interval = values.interval;
  if (values.startDate !== rule.startDate) input.startDate = values.startDate;
  return input;
}
