import { describe, expect, it } from 'vitest';
import {
  addDaysDateOnly,
  resolveVnComparison,
  resolveVnDateRange,
  resolveVnMonth,
  vnTodayLabel,
  weekdayLabelVi,
} from './vn-date-range';

const TODAY = '2026-12-21'; // Monday

describe('vn-date-range helpers', () => {
  it('labels Vietnamese weekdays and today', () => {
    expect(weekdayLabelVi('2026-12-21')).toBe('Thứ Hai');
    expect(weekdayLabelVi('2026-12-22')).toBe('Thứ Ba');
    expect(weekdayLabelVi('2026-12-27')).toBe('Chủ Nhật');
    expect(vnTodayLabel(TODAY)).toBe('Thứ Hai, ngày 2026-12-21');
  });

  it('adds calendar days across month/year boundaries', () => {
    expect(addDaysDateOnly('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysDateOnly('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('resolveVnDateRange', () => {
  it('resolves "hôm nay" and "trong ngày" to today..today', () => {
    expect(resolveVnDateRange('Hôm nay tiêu bao nhiêu?', TODAY)).toMatchObject({
      fromDate: TODAY,
      toDate: TODAY,
    });
    expect(resolveVnDateRange('trong ngày hôm nay chi gì', TODAY)).toMatchObject({
      fromDate: TODAY,
      toDate: TODAY,
    });
  });

  it('resolves "hôm qua" and "hôm kia" to single days', () => {
    expect(resolveVnDateRange('hôm qua ăn lẩu hết 450k', TODAY)).toMatchObject({
      fromDate: '2026-12-20',
      toDate: '2026-12-20',
    });
    expect(resolveVnDateRange('hôm kia đổ xăng', TODAY)).toMatchObject({
      fromDate: '2026-12-19',
      toDate: '2026-12-19',
    });
  });

  it('resolves "3 ngày trước" to exactly the single day T-3', () => {
    expect(resolveVnDateRange('3 ngày trước tiêu gì?', TODAY)).toMatchObject({
      fromDate: '2026-12-18',
      toDate: '2026-12-18',
      label: '3 ngày trước',
    });
  });

  it('resolves "3 ngày qua" / "3 ngày gần đây" to the inclusive window T-2..T', () => {
    expect(resolveVnDateRange('3 ngày qua tôi chi bao nhiêu?', TODAY)).toMatchObject({
      fromDate: '2026-12-19',
      toDate: '2026-12-21',
      label: '3 ngày qua',
    });
    expect(resolveVnDateRange('xem chi tiêu 3 ngày gần đây', TODAY)).toMatchObject({
      fromDate: '2026-12-19',
      toDate: '2026-12-21',
    });
    expect(resolveVnDateRange('7 ngày vừa qua', TODAY)).toMatchObject({
      fromDate: '2026-12-15',
      toDate: '2026-12-21',
    });
  });

  it('resolves "tuần này" / "trong tuần" to Monday..today and "tuần trước" to the previous full week', () => {
    expect(resolveVnDateRange('Tổng chi tiêu trong tuần', '2026-12-23')).toMatchObject({
      fromDate: '2026-12-21',
      toDate: '2026-12-23',
      label: 'Tuần này',
    });
    expect(resolveVnDateRange('chi tiêu tuần này', '2026-12-21')).toMatchObject({
      fromDate: '2026-12-21',
      toDate: '2026-12-21',
    });
    expect(resolveVnDateRange('chi tiêu tuần trước', '2026-12-23')).toMatchObject({
      fromDate: '2026-12-14',
      toDate: '2026-12-20',
      label: 'Tuần trước',
    });
  });

  it('resolves "tháng này" to month start..today and "tháng trước" to the full previous month', () => {
    expect(resolveVnDateRange('Tháng này tôi đã chi tiêu bao nhiêu?', TODAY)).toMatchObject({
      fromDate: '2026-12-01',
      toDate: '2026-12-21',
      label: 'Tháng này',
    });
    expect(resolveVnDateRange('chi tiêu tháng trước', '2026-01-15')).toMatchObject({
      fromDate: '2025-12-01',
      toDate: '2025-12-31',
      label: 'Tháng trước',
    });
  });

  it('resolves explicit dates and explicit ranges', () => {
    expect(resolveVnDateRange('ngày 20/12 ăn gì', TODAY)).toMatchObject({
      fromDate: '2026-12-20',
      toDate: '2026-12-20',
    });
    expect(resolveVnDateRange('từ 1/12 đến 10/12 chi bao nhiêu', TODAY)).toMatchObject({
      fromDate: '2026-12-01',
      toDate: '2026-12-10',
    });
    expect(resolveVnDateRange('ngày 5 tháng 11 năm 2026', TODAY)).toMatchObject({
      fromDate: '2026-11-05',
      toDate: '2026-11-05',
    });
    expect(resolveVnDateRange('giao dịch 2026-11-03', TODAY)).toMatchObject({
      fromDate: '2026-11-03',
      toDate: '2026-11-03',
    });
  });

  it('returns null when no date phrase is present', () => {
    expect(resolveVnDateRange('số dư tài khoản của tôi', TODAY)).toBeNull();
    expect(resolveVnDateRange('xin chào', TODAY)).toBeNull();
  });
});

describe('resolveVnMonth', () => {
  it('resolves current, previous and explicit months', () => {
    expect(resolveVnMonth('ngân sách tháng này', TODAY)).toMatchObject({
      year: 2026,
      month: 12,
    });
    expect(resolveVnMonth('ngân sách tháng trước', '2026-01-10')).toMatchObject({
      year: 2025,
      month: 12,
    });
    expect(resolveVnMonth('ngân sách tháng 11/2026', TODAY)).toMatchObject({
      year: 2026,
      month: 11,
    });
    expect(resolveVnMonth('số dư', TODAY)).toBeNull();
  });
});

describe('resolveVnComparison', () => {
  it('compares this month to date against the same clamped day window last month', () => {
    expect(resolveVnComparison('So sánh với tháng trước', TODAY)).toMatchObject({
      kind: 'month',
      periodA: { fromDate: '2026-12-01', toDate: '2026-12-21' },
      periodB: { fromDate: '2026-11-01', toDate: '2026-11-21' },
    });
  });

  it('clamps the baseline day to the previous month length', () => {
    const comparison = resolveVnComparison('so sánh tháng này với tháng trước', '2026-03-31');
    expect(comparison?.periodA).toMatchObject({ fromDate: '2026-03-01', toDate: '2026-03-31' });
    expect(comparison?.periodB).toMatchObject({ fromDate: '2026-02-01', toDate: '2026-02-28' });
  });

  it('compares week to date against the same weekday window last week', () => {
    const comparison = resolveVnComparison('so sánh tuần này với tuần trước', '2026-12-23');
    expect(comparison).toMatchObject({
      kind: 'week',
      periodA: { fromDate: '2026-12-21', toDate: '2026-12-23' },
      periodB: { fromDate: '2026-12-14', toDate: '2026-12-16' },
    });
  });

  it('returns null when the message is not a comparison', () => {
    expect(resolveVnComparison('hôm nay tiêu bao nhiêu', TODAY)).toBeNull();
  });

  it('treats plain "tháng trước"/"tuần trước" as period lookups, not comparisons', () => {
    expect(resolveVnComparison('chi tiêu tháng trước', TODAY)).toBeNull();
    expect(resolveVnComparison('chi tiêu tuần trước', TODAY)).toBeNull();
    expect(resolveVnDateRange('chi tiêu tháng trước', TODAY)).toMatchObject({
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      label: 'Tháng trước',
    });
  });
});
