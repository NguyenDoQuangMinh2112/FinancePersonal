import { describe, expect, it } from 'vitest';
import { extractAmountAndDate, parseVnExpense, parseVnExpenseItems } from './vn-expense-parser';

const NOW = new Date(2026, 11, 21); // 2026-12-21, local time, matches system date used in dev

describe('parseVnExpense', () => {
  it('parses a "k" amount and relative "hôm qua" date into an EXPENSE', () => {
    const result = parseVnExpense('hôm qua ăn lẩu hết 450k', { now: NOW });
    expect(result.isTransaction).toBe(true);
    expect(result.type).toBe('EXPENSE');
    expect(result.amount).toBe(450_000);
    expect(result.transactionDate).toBe('2026-12-20');
    expect(result.categoryName).toBe('Food');
    expect(result.miloMood).toBe('saving');
  });

  it('parses a "triệu" amount and defaults to today when no date phrase is present', () => {
    const result = parseVnExpense('đổ xăng 1 triệu', { now: NOW });
    expect(result.amount).toBe(1_000_000);
    expect(result.transactionDate).toBe('2026-12-21');
    expect(result.categoryName).toBe('Transportation');
  });

  it('recognizes income keywords and resolves to the Salary category', () => {
    const result = parseVnExpense('nhận lương 15 triệu', { now: NOW });
    expect(result.type).toBe('INCOME');
    expect(result.categoryName).toBe('Salary');
    expect(result.miloMood).toBe('happy');
  });

  it('falls back to Other with a warning when no keyword matches', () => {
    const result = parseVnExpense('mua đồ linh tinh 200k', { now: NOW });
    expect(result.categoryName).toBe('Other');
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it.each(['học võ 1 triệu', 'đóng tiền tập võ 500k', 'võ thuật 400k', 'karate 200k'])(
    'maps martial-arts expenses (%s) to Healthcare instead of Other',
    (text) => {
      const result = parseVnExpense(text, { now: NOW });
      expect(result.isTransaction).toBe(true);
      expect(result.type).toBe('EXPENSE');
      expect(result.categoryName).toBe('Healthcare');
      expect(result.warnings).toEqual([]);
    },
  );

  it('keeps "mua quà cho vợ" in Shopping instead of matching bare "vo" as martial arts', () => {
    const result = parseVnExpense('mua quà cho vợ 500k', { now: NOW });
    expect(result.categoryName).toBe('Shopping');
  });

  it('is not a transaction when no amount is found', () => {
    const result = parseVnExpense('tôi muốn xem báo cáo tháng này', { now: NOW });
    expect(result.isTransaction).toBe(false);
    expect(result.miloMood).toBe('thinking');
  });

  it.each(['xin chào', 'chào Milo, hôm nay thế nào?', 'hello', 'hi', 'Milo ơi'])(
    'greets back warmly with usage examples for %j instead of the generic "no amount" reply',
    (text) => {
      const result = parseVnExpense(text, { now: NOW });
      expect(result.isTransaction).toBe(false);
      expect(result.miloMood).toBe('welcome');
      expect(result.replyVi).toContain('cà phê 30 nghìn');
    },
  );

  it('returns null from extractAmountAndDate when there is no amount', () => {
    expect(extractAmountAndDate('xin chào', { now: NOW })).toBeNull();
  });

  it('never treats day/month durations or slashed dates as money amounts', () => {
    expect(extractAmountAndDate('3 ngày trước tiêu gì?', { now: NOW })).toBeNull();
    expect(extractAmountAndDate('xem chi tiêu 2 tuần qua', { now: NOW })).toBeNull();
    expect(parseVnExpense('3 ngày trước tiêu gì?', { now: NOW }).isTransaction).toBe(false);
    expect(extractAmountAndDate('giao dịch ngày 20/12', { now: NOW })).toBeNull();
  });

  it('extractAmountAndDate normalizes amount and relative date independently of category logic', () => {
    const result = extractAmountAndDate('hôm kia trả nợ 2 triệu', { now: NOW });
    expect(result).toEqual({ amount: 2_000_000, transactionDate: '2026-12-19' });
  });

  it.each([
    ['2 củ rưỡi', 2_500_000],
    ['1 chai rưỡi', 1_500_000],
    ['50 cành', 50_000],
    ['150 cành', 150_000],
    ['1 triệu rưỡi', 1_500_000],
    ['1m5', 1_500_000],
    ['1k5', 1_500],
  ])('parses the Vietnamese slang amount %j as %d VND', (text, expectedAmount) => {
    const result = parseVnExpense(`đổ xăng ${text}`, { now: NOW });
    expect(result.amount).toBe(expectedAmount);
  });

  it.each([
    ['do xang 15 trieu', 15_000_000],
    ['do xang 2 cu', 2_000_000],
    ['do xang 2 cu ruoi', 2_500_000],
    ['do xang 1 chai ruoi', 1_500_000],
    ['do xang 50 canh', 50_000],
    ['do xang 30 nghin', 30_000],
    ['do xang 1 ty', 1_000_000_000],
  ])('parses the unaccented amount in %j as %d VND', (text, expectedAmount) => {
    expect(parseVnExpense(text, { now: NOW }).amount).toBe(expectedAmount);
  });

  it('asks back instead of guessing when more than one amount appears in the message', () => {
    const result = parseVnExpense('tôi có 30 nghìn tiền mặt và 15 triệu trong ngân hàng', {
      now: NOW,
    });
    expect(result.isTransaction).toBe(false);
    expect(result.miloMood).toBe('thinking');
    expect(result.replyVi).toContain('30.000đ');
    expect(result.replyVi).toContain('15.000.000đ');
  });

  it('extractAmountAndDate returns null (not a guess) for an ambiguous multi-amount message', () => {
    expect(
      extractAmountAndDate('tôi có 30 nghìn tiền mặt và 15 triệu trong ngân hàng', { now: NOW }),
    ).toBeNull();
  });
});

describe('parseVnExpenseItems', () => {
  const brief = (text: string) =>
    parseVnExpenseItems(text, { now: NOW })?.map((item) => [
      item.type,
      item.amount,
      item.transactionDate,
      item.description,
    ]);

  it('splits one message into one expense per priced clause, sharing the stated day', () => {
    expect(brief('hôm nay tôi ăn trưa 30k, uống nước 35k, mua rau hết 23k')).toEqual([
      ['EXPENSE', 30_000, '2026-12-21', 'Ăn trưa'],
      ['EXPENSE', 35_000, '2026-12-21', 'Uống nước'],
      ['EXPENSE', 23_000, '2026-12-21', 'Mua rau'],
    ]);
    expect(brief('hôm qua phở 45k và cà phê 30k')).toEqual([
      ['EXPENSE', 45_000, '2026-12-20', 'Phở'],
      ['EXPENSE', 30_000, '2026-12-20', 'Cà phê'],
    ]);
    // "và" inside one priced clause stays part of its description.
    expect(brief('bánh mì và sữa 30k, trà 20k')?.map((item) => item[3])).toEqual([
      'Bánh mì và sữa',
      'Trà',
    ]);
    expect(brief('lương 15 triệu, ăn tối 200k')?.map((item) => item[0])).toEqual([
      'INCOME',
      'EXPENSE',
    ]);
  });

  it('refuses to guess: single amounts, totals and unsplittable clauses return null', () => {
    expect(brief('ăn trưa 30k')).toBeUndefined();
    expect(brief('ăn trưa 30k, nước 35k, tổng cộng 65k')).toBeUndefined();
    expect(brief('chuyển 500k cho mẹ 200k')).toBeUndefined();
  });

  it('reads a counted quantity as a quantity, not an amount', () => {
    expect(parseVnExpense('2 ly cà phê 50k', { now: NOW })).toMatchObject({
      isTransaction: true,
      amount: 50_000,
    });
  });
});
