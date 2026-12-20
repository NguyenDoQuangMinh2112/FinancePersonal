import { describe, expect, it } from 'vitest';
import { MAX_CAPTURE_LENGTH, parseCapture } from './capture-parser';

const NOW = new Date(2026, 11, 19, 9, 30, 0);

describe('parseCapture (local FinMate Assistant rules preview)', () => {
  it('turns the standard mixed Vietnamese utterance into three draft expenses', () => {
    const result = parseCapture('sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k', {
      now: NOW,
    });

    expect(result.drafts).toHaveLength(3);
    expect(result.drafts.map((item) => item.amount)).toEqual([45000, 30000, 52000]);
    expect(result.drafts.map((item) => item.description)).toEqual(['Ăn phở', 'Cà phê', 'Grab']);
    expect(result.drafts.map((item) => item.categoryId)).toEqual(['food', 'food', 'transport']);
    expect(result.drafts.every((item) => item.type === 'EXPENSE')).toBe(true);
    expect(result.drafts.every((item) => item.accountId === 'cash')).toBe(true);
    expect(result.drafts.every((item) => item.transactionDate === '2026-12-19')).toBe(true);
    expect(result.drafts.every((item) => item.needsReview === false)).toBe(true);
    expect(result.drafts.reduce((sum, item) => sum + item.amount, 0)).toBe(127000);
  });

  it('recognizes income phrases with the matching category and account', () => {
    const salary = parseCapture('nhận lương 15 triệu', { now: NOW }).drafts;
    expect(salary).toHaveLength(1);
    expect(salary[0]).toMatchObject({
      type: 'INCOME',
      amount: 15_000_000,
      categoryId: 'salary',
      accountId: 'bank',
      description: 'Nhận lương',
    });

    const bonus = parseCapture('thưởng dự án 2tr', { now: NOW }).drafts;
    expect(bonus[0]).toMatchObject({
      type: 'INCOME',
      amount: 2_000_000,
      categoryId: 'bonus',
      accountId: 'bank',
    });
  });

  it('separates rent into its own housing category', () => {
    const rent = parseCapture('đóng tiền trọ 2 triệu', { now: NOW }).drafts;
    expect(rent).toHaveLength(1);
    expect(rent[0]).toMatchObject({
      type: 'EXPENSE',
      amount: 2_000_000,
      categoryId: 'housing',
      accountId: 'bank',
    });
  });

  it('parses VND shorthand, decimal comma, grouping and accentless input', () => {
    const decimal = parseCapture('mua đồ 1,5 triệu', { now: NOW }).drafts;
    expect(decimal).toHaveLength(1);
    expect(decimal[0]?.amount).toBe(1_500_000);

    const grouped = parseCapture('tiền điện 120.000đ', { now: NOW }).drafts;
    expect(grouped[0]).toMatchObject({
      amount: 120_000,
      categoryId: 'bills',
      accountId: 'bank',
    });

    const accentless = parseCapture('ca phe 30k', { now: NOW }).drafts;
    expect(accentless[0]).toMatchObject({
      amount: 30_000,
      categoryId: 'food',
      description: 'Ca phe',
      needsReview: false,
    });
  });

  it('flags bare small numbers as needing review and scales them to thousands', () => {
    const result = parseCapture('mua đồ 200', { now: NOW });

    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0]).toMatchObject({
      amount: 200_000,
      needsReview: true,
    });
    expect(result.drafts[0]?.warnings.join(' ')).toMatch(/chưa rõ đơn vị/);
  });

  it('resolves relative dates in local time', () => {
    expect(parseCapture('hôm qua mua sách 120k', { now: NOW }).drafts[0]?.transactionDate).toBe(
      '2026-12-18',
    );
    expect(parseCapture('hôm kia grab 52k', { now: NOW }).drafts[0]?.transactionDate).toBe(
      '2026-12-17',
    );
    expect(parseCapture('ngày mai đóng học phí 2tr', { now: NOW }).drafts[0]?.transactionDate).toBe(
      '2026-12-20',
    );
  });

  it('splits clauses by commas, semicolons, newlines and “và”', () => {
    const result = parseCapture('cà phê 30 nghìn và grab 52k\nmua sách 120k', { now: NOW });

    expect(result.drafts.map((item) => item.amount)).toEqual([30000, 52000, 120000]);
  });

  it('returns a clarifying message when no amount is recognized or input is empty', () => {
    const noAmount = parseCapture('hôm nay vui quá', { now: NOW });
    expect(noAmount.drafts).toHaveLength(0);
    expect(noAmount.clarifyingMessage).toMatch(/Mình chưa hiểu khoản chi nào/);

    const blank = parseCapture('   ', { now: NOW });
    expect(blank.drafts).toHaveLength(0);
    expect(blank.clarifyingMessage).toBeTruthy();

    const tooLong = parseCapture('a'.repeat(MAX_CAPTURE_LENGTH + 1), { now: NOW });
    expect(tooLong.drafts).toHaveLength(0);
    expect(tooLong.clarifyingMessage).toMatch(/quá dài/);
  });

  it('caps drafts at 20 per capture with a warning', () => {
    const input = Array.from({ length: 21 }, (_, index) => `cà phê ${index + 1}0k`).join(', ');
    const result = parseCapture(input, { now: NOW });

    expect(result.drafts).toHaveLength(20);
    expect(result.warnings.join(' ')).toMatch(/tối đa 20 khoản/);
  });
});
