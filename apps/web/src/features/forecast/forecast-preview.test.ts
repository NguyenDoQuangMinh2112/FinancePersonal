import { describe, expect, it } from 'vitest';
import {
  adjustmentMonthCount,
  describeAdjustment,
  describeCustomBaseline,
} from './forecast-preview';

describe('adjustmentMonthCount', () => {
  it('counts start to end inclusive, like the forecast engine', () => {
    expect(adjustmentMonthCount('2027-03', '')).toBe(1);
    expect(adjustmentMonthCount('2027-03', '2027-03')).toBe(1);
    expect(adjustmentMonthCount('2027-03', '2027-08')).toBe(6);
    expect(adjustmentMonthCount('2027-11', '2028-02')).toBe(4);
    expect(adjustmentMonthCount('2027-05', '2027-03')).toBeNull();
  });
});

describe('describeAdjustment', () => {
  const row = { direction: 'EXPENSE' as const, startMonth: '2027-03', endMonth: '2027-08' };

  it('multiplies a repeating amount by its months', () => {
    expect(describeAdjustment({ ...row, amountDigits: '3000000' })).toBe(
      'Chi thêm 3.000.000đ × 6 tháng = 18.000.000đ (Tháng 3/2027 – Tháng 8/2027).',
    );
  });

  it('describes one-time income', () => {
    expect(
      describeAdjustment({ ...row, direction: 'INCOME', amountDigits: '5000000', endMonth: '' }),
    ).toBe('Thu thêm 5.000.000đ một lần vào Tháng 3/2027.');
  });

  it('stays exact for the largest MoneyInput amount', () => {
    expect(describeAdjustment({ ...row, amountDigits: '999999999999', endMonth: '2029-02' })).toBe(
      'Chi thêm 999.999.999.999đ × 24 tháng = 23.999.999.999.976đ (Tháng 3/2027 – Tháng 2/2029).',
    );
  });

  it('shows nothing until the row is valid', () => {
    expect(describeAdjustment({ ...row, amountDigits: '' })).toBeNull();
    expect(describeAdjustment({ ...row, amountDigits: '0' })).toBeNull();
    expect(describeAdjustment({ ...row, amountDigits: '100', endMonth: '2027-01' })).toBeNull();
  });
});

describe('describeCustomBaseline', () => {
  it('shows the monthly surplus and its total over the horizon', () => {
    expect(describeCustomBaseline('15000000', '12000000', 12)).toBe(
      'Mỗi tháng dư 3.000.000đ, tức dư 36.000.000đ sau 12 tháng (chưa tính mua sắm, sự kiện và điều chỉnh).',
    );
  });

  it('shows a shortfall without a minus sign', () => {
    expect(describeCustomBaseline('10000000', '12500000', 6)).toBe(
      'Mỗi tháng thiếu 2.500.000đ, tức thiếu 15.000.000đ sau 6 tháng (chưa tính mua sắm, sự kiện và điều chỉnh).',
    );
  });

  it('handles break-even and missing values', () => {
    expect(describeCustomBaseline('0', '0', 12)).toBe(
      'Thu nhập vừa đủ cho chi tiêu mỗi tháng (chưa tính mua sắm, sự kiện và điều chỉnh).',
    );
    expect(describeCustomBaseline('', '12000000', 12)).toBeNull();
  });
});
