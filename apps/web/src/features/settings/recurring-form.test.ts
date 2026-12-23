import { describe, expect, it } from 'vitest';
import type { RecurringRuleDto } from '@finmate/contracts';
import {
  initialRecurringForm,
  toCreateRecurringInput,
  toUpdateRecurringInput,
  validateRecurringForm,
} from './recurring-form';

const RULE: RecurringRuleDto = {
  id: 'rule-1',
  type: 'EXPENSE',
  amount: '5000000.00',
  currency: 'VND',
  category: { id: 'cat-1', name: 'Nhà ở', kind: 'EXPENSE' },
  account: { id: 'acc-1', name: 'Vietcombank', type: 'BANK' },
  description: 'Tiền nhà',
  notes: null,
  frequency: 'MONTHLY',
  interval: 1,
  startDate: '2026-01-05',
  endDate: null,
  nextOccurrenceDate: '2027-01-05',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('recurring form helpers', () => {
  it('sends only changed fields so locked schedule keys are never touched', () => {
    const values = initialRecurringForm(RULE, '2026-12-22');
    expect(toUpdateRecurringInput(RULE, values)).toEqual({});

    expect(
      toUpdateRecurringInput(RULE, {
        ...values,
        amountDigits: '5500000',
        notes: '  ',
        endDate: '2027-06-30',
      }),
    ).toEqual({ amount: '5500000.00', endDate: '2027-06-30' });

    expect(toUpdateRecurringInput(RULE, { ...values, endDate: '', interval: 2 })).toEqual({
      interval: 2,
    });
  });

  it('keeps cents untouched when the whole-VND amount is unchanged', () => {
    const withCents = { ...RULE, amount: '5000000.50' };
    expect(
      toUpdateRecurringInput(withCents, initialRecurringForm(withCents, '2026-12-22')),
    ).toEqual({});
  });

  it('builds the create payload with canonical money and null optionals', () => {
    const values = {
      ...initialRecurringForm(null, '2026-12-22'),
      amountDigits: '15000000',
      categoryId: 'cat-2',
      accountId: 'acc-1',
      description: '  Lương  ',
      type: 'INCOME' as const,
    };
    expect(toCreateRecurringInput(values)).toEqual({
      type: 'INCOME',
      amount: '15000000.00',
      categoryId: 'cat-2',
      accountId: 'acc-1',
      description: 'Lương',
      notes: null,
      frequency: 'MONTHLY',
      interval: 1,
      startDate: '2026-12-22',
      endDate: null,
    });
  });

  it('validates required fields and date rules', () => {
    const today = '2026-12-22';
    const empty = { ...initialRecurringForm(null, today), startDate: '2026-12-01' };
    expect(validateRecurringForm(empty, { today, rule: null })).toEqual({
      amountDigits: 'Nhập số tiền lớn hơn 0đ.',
      categoryId: 'Chọn danh mục.',
      accountId: 'Chọn tài khoản.',
      description: 'Vui lòng nhập mô tả.',
      startDate: 'Ngày bắt đầu phải từ hôm nay trở đi.',
    });

    // Editing keeps a past start date valid but a newly chosen end date must not be in the past.
    const edit = { ...initialRecurringForm(RULE, today), endDate: '2026-12-01' };
    expect(validateRecurringForm(edit, { today, rule: RULE })).toEqual({
      endDate: 'Ngày kết thúc phải từ hôm nay trở đi.',
    });
    expect(
      validateRecurringForm({ ...edit, endDate: '2025-12-31' }, { today, rule: RULE }),
    ).toEqual({ endDate: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' });
  });
});
