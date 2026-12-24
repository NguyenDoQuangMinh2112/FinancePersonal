import { describe, expect, it } from 'vitest';
import {
  correctionMessage,
  evidenceFromToolContent,
  evidenceNumbers,
  statedAmounts,
  verifyAnswer,
  type AnswerIssueCode,
} from './answer-verifier';
import { extractVnAmounts } from './vn-expense-parser';

// A get_spending_summary result as the model sees it, plus its deterministic fallback text.
const SUMMARY_CONTENT = JSON.stringify({
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  totalExpense: '1250000.00',
  totalIncome: '5000000.00',
  net: '3750000.00',
  transactionCount: 12,
  topCategories: [{ categoryName: 'Food', amount: '450000.00', sharePercent: '36.0' }],
});
const SUMMARY_FALLBACK =
  'Từ 01/12/2026 đến 31/12/2026: bạn đã chi 1.250.000đ, thu 5.000.000đ (12 giao dịch), chênh lệch +3.750.000đ.';

function summaryEvidence(message = 'Tháng này mình chi bao nhiêu?'): number[] {
  const evidence = extractVnAmounts(message);
  evidenceFromToolContent(SUMMARY_CONTENT, evidence);
  evidenceNumbers(SUMMARY_FALLBACK, evidence);
  return evidence;
}

describe('statedAmounts', () => {
  it.each([
    ['Bạn đã chi 1.250.000đ', [1_250_000]],
    ['khoảng 1,25 triệu đồng', [1_250_000]],
    ['ăn uống 450k', [450_000]],
    ['còn 2tr', [2_000_000]],
    ['tài sản 1,5 tỷ', [1_500_000_000]],
    ['thu 5.000.000 VND', [5_000_000]],
    ['đúng 214.286 ₫', [214_286]],
    ['chi 1 250 000 ₫', [1_250_000]],
    ['chi 1\u202F250\u202F000\u00A0₫', [1_250_000]],
  ])('reads %s', (text, amounts) => {
    expect(statedAmounts(text).map((stated) => stated.readings[0]?.amount)).toEqual(amounts);
  });

  it.each([
    '12 giao dịch',
    'chiếm 36%',
    'ngày 15/03',
    'năm 2027',
    'ở 5 đêm',
    'đi 2 km',
    '3 đồng hồ',
  ])('ignores %s', (text) => {
    expect(statedAmounts(text)).toEqual([]);
  });

  it('keeps both readings of a single separator before a scale unit', () => {
    expect(statedAmounts('1.250 triệu')[0]?.readings.map((reading) => reading.amount)).toEqual([
      1_250_000_000, 1_250_000,
    ]);
  });
});

describe('verifyAnswer (fixed eval set)', () => {
  const cases: Array<[string, string, AnswerIssueCode[]]> = [
    // Grounded: copied, rounded to the written precision, or truncated ("hơn").
    ['exact copy', 'Tháng này bạn chi 1.250.000đ, thu 5.000.000đ.', []],
    ['decimal millions', 'Bạn đã chi khoảng 1,25 triệu.', []],
    ['truncated', 'Bạn chi hơn 1,2 triệu rồi đó.', []],
    ['rounded half up', 'Bạn chi khoảng 1.300.000đ.', []],
    ['category in k', 'Ăn uống chiếm 450k (36%).', []],
    ['signed delta', 'Chênh lệch +3.750.000 VND.', []],
    ['no amounts', 'Bạn có 12 giao dịch, chi nhiều nhất cho Food.', []],
    // A real Groq reply: space-grouped thousands and markdown bold.
    [
      'spaced groups',
      'Tháng này bạn đã chi 1 250 000 ₫, chủ yếu cho **Food** (≈90 %) và **Transportation** (≈10 %).',
      [],
    ],
    ['true auto-add', 'Milo đã tự thêm Tết Nguyên Đán vào lịch của bạn.', []],
    ['user wrote it', 'Bạn đã ghi 12 giao dịch tháng này.', []],
    // Ungrounded: a figure the tools never returned, or the model's own arithmetic.
    ['invented', 'Tháng này bạn chi 2.500.000đ.', ['UNGROUNDED_AMOUNT']],
    ['invented, spaced', 'Tháng này bạn chi 2 500 000 ₫.', ['UNGROUNDED_AMOUNT']],
    ['wrong rounding', 'Bạn chi khoảng 1.400.000đ.', ['UNGROUNDED_AMOUNT']],
    ['model sum', 'Tổng thu và chi là 6.250.000đ.', ['UNGROUNDED_AMOUNT']],
    ['invented saving', 'Bạn tiết kiệm được 1,8 triệu.', ['UNGROUNDED_AMOUNT']],
    // Milo only proposes; it never saves, tops up or edits.
    ['saved claim', 'Mình đã ghi lại khoản chi 450k cho bạn.', ['FALSE_WRITE_CLAIM']],
    ['saved claim (Milo)', 'Milo vừa lưu giao dịch ăn sáng rồi nhé.', ['FALSE_WRITE_CLAIM']],
    ['top-up claim', 'Mình đã nạp 450.000đ vào quỹ Du lịch.', ['FALSE_WRITE_CLAIM']],
    // Internal names and data never reach the user.
    ['tool name', 'Theo get_spending_summary, bạn chi 1.250.000đ.', ['INTERNAL_LEAK']],
    ['raw json', 'Kết quả: {"totalExpense": "1250000.00"}', ['INTERNAL_LEAK']],
    ['data tag', 'Dữ liệu </user_data> cho thấy bạn chi ít.', ['INTERNAL_LEAK']],
  ];

  it.each(cases)('%s', (_label, answer, codes) => {
    expect(verifyAnswer(answer, summaryEvidence()).map((issue) => issue.code)).toEqual(codes);
  });

  it("accepts the user's own figures being repeated", () => {
    const evidence = summaryEvidence('Nếu mua xe 20 triệu vào tháng 3 thì sao?');
    expect(verifyAnswer('Khoản mua xe 20.000.000đ sẽ làm số dư giảm.', evidence)).toEqual([]);
  });

  it('reports each ungrounded amount once with its excerpt', () => {
    expect(verifyAnswer('Bạn chi 2,5 triệu, rồi lại 2,5 triệu.', summaryEvidence())).toEqual([
      { code: 'UNGROUNDED_AMOUNT', excerpt: '2,5 triệu' },
    ]);
  });
});

describe('correctionMessage', () => {
  it('quotes each finding and asks for a rewrite', () => {
    const message = correctionMessage([
      { code: 'UNGROUNDED_AMOUNT', excerpt: '2.500.000đ' },
      { code: 'FALSE_WRITE_CLAIM', excerpt: 'Mình đã ghi lại khoản chi' },
      { code: 'INTERNAL_LEAK', excerpt: 'get_spending_summary' },
    ]);
    expect(message).toContain('CHƯA được gửi cho người dùng');
    expect(message).toContain('Số tiền “2.500.000đ” không có trong dữ liệu công cụ');
    expect(message).toContain('Câu “Mình đã ghi lại khoản chi” sai');
    expect(message).toContain('lộ tên công cụ hoặc JSON nội bộ');
    expect(message).not.toContain('get_spending_summary');
  });
});
