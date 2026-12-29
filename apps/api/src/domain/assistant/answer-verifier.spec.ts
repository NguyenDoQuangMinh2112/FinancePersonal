import { describe, expect, it } from 'vitest';
import {
  addToolEvidence,
  correctionMessage,
  statedAmounts,
  statedPercents,
  verifyAnswer,
  type AnswerEvidence,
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

function summaryEvidence(message = 'Tháng này mình chi bao nhiêu?'): AnswerEvidence {
  const evidence: AnswerEvidence = {
    toolAmounts: [],
    userAmounts: extractVnAmounts(message),
    percents: statedPercents(message).map((stated) => stated.value),
  };
  addToolEvidence(evidence, { content: SUMMARY_CONTENT, fallbackText: SUMMARY_FALLBACK });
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
    ['spaced groups', 'Tháng này bạn đã chi 1 250 000 ₫, chủ yếu cho **Food** (≈36 %).', []],
    ['true auto-add', 'Milo đã tự thêm Tết Nguyên Đán vào lịch của bạn.', []],
    ['user wrote it', 'Bạn đã ghi 12 giao dịch tháng này.', []],
    // Ungrounded: a figure the tools never returned, or the model's own arithmetic.
    ['invented', 'Tháng này bạn chi 2.600.000đ.', ['UNGROUNDED_AMOUNT']],
    ['invented, spaced', 'Tháng này bạn chi 2 600 000 ₫.', ['UNGROUNDED_AMOUNT']],
    ['wrong rounding', 'Bạn chi khoảng 1.400.000đ.', ['UNGROUNDED_AMOUNT']],
    ['sum of two amounts', 'Tổng thu và chi là 6.250.000đ.', []],
    ['difference of two amounts', 'Trừ tiền ăn, bạn chi 800.000đ.', []],
    ['sum off by a little', 'Tổng thu và chi là 6.260.000đ.', ['UNGROUNDED_AMOUNT']],
    ['sum of three amounts', 'Tổng cộng 6.700.000đ.', ['UNGROUNDED_AMOUNT']],
    ['invented percent', 'Ăn uống chiếm 40% tổng chi.', ['UNGROUNDED_PERCENT']],
    ['invented percent in words', 'Chiếm 40 phần trăm.', ['UNGROUNDED_PERCENT']],
    ['count is not a percent', 'Bạn chi 12% thu nhập.', ['UNGROUNDED_PERCENT']],
    ['invented saving', 'Bạn tiết kiệm được 1,8 triệu.', ['UNGROUNDED_AMOUNT']],
    // Milo only proposes; it never saves, tops up or edits.
    ['saved claim', 'Mình đã ghi lại khoản chi 450k cho bạn.', ['FALSE_WRITE_CLAIM']],
    [
      'proposal with no card',
      'Mình đã chuẩn bị đề xuất: chi 450k. Bạn kiểm tra rồi bấm Lưu nhé!',
      ['UNBACKED_PROPOSAL'],
    ],
    ['proposal with no card (short)', 'Đã soạn 2 đề xuất cho bạn.', ['UNBACKED_PROPOSAL']],
    ['offer to propose', 'Bạn muốn mình chuẩn bị đề xuất không?', []],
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

  it("never adds up the user's own figures with a tool's", () => {
    const evidence = summaryEvidence('Nếu mua xe 20 triệu thì sao?');
    expect(verifyAnswer('Tổng chi sẽ là 21.250.000đ.', evidence)).toEqual([
      { code: 'UNGROUNDED_AMOUNT', excerpt: '21.250.000đ' },
    ]);
  });

  it('accepts percentages from tools (rounded to one decimal, sign ignored) and the user', () => {
    const evidence = summaryEvidence('Mình muốn tiết kiệm 20% thì sao?');
    addToolEvidence(evidence, {
      content: JSON.stringify({ expensePercent: '-12.0', utilizationPercent: 45.26 }),
      fallbackText: 'Đi lại tăng 7,5%.',
      uiPayload: { summary_card: { budgets: [{ utilizationPercent: '88.4' }] } },
    });
    const text =
      'Chi giảm 12%, đã dùng 45,3% ngân sách, đi lại tăng 7,5 %, nhóm khác 88.4%; mốc 20%.';
    expect(verifyAnswer(text, evidence)).toEqual([]);
    // Rounded further than one decimal is a different figure.
    expect(verifyAnswer('Đã dùng 45% ngân sách.', evidence)).toEqual([
      { code: 'UNGROUNDED_PERCENT', excerpt: '45%' },
    ]);
  });

  it('flags a claim that something was remembered before the user approved it', () => {
    const codes = verifyAnswer('Mình đã ghi nhớ rồi nhé!', summaryEvidence()).map((i) => i.code);
    expect(codes).toEqual(['FALSE_WRITE_CLAIM']);
  });

  it('reports each ungrounded amount once with its excerpt', () => {
    expect(verifyAnswer('Bạn chi 2,6 triệu, rồi lại 2,6 triệu.', summaryEvidence())).toEqual([
      { code: 'UNGROUNDED_AMOUNT', excerpt: '2,6 triệu' },
    ]);
  });
});

describe('verifyAnswer: claims with nobody named', () => {
  it.each([
    'Đã lưu giao dịch ăn trưa 450k nhé!',
    'Đã ghi nhận khoản chi 450.000đ hôm qua.',
    'Giao dịch đã được ghi vào sổ.',
    'Khoản chi 450.000đ đã được lưu.',
    'Đã thêm vào sổ!',
    'Đã tạo sự kiện thành công',
    'Xong rồi, đã lưu giao dịch của bạn.',
    '✅ Đã lưu!',
    'Đã lưu 2 giao dịch: phở và cà phê.',
    'Bạn chi 450k cho Food. Đã cập nhật ngân sách.',
    'Đã ghi nhớ nhé!',
    'Mình đã tạo sự kiện sinh nhật mẹ.',
  ])('flags "%s"', (answer) => {
    const codes = verifyAnswer(answer, summaryEvidence()).map((issue) => issue.code);
    expect(codes).toEqual(['FALSE_WRITE_CLAIM']);
  });

  it.each([
    'Bạn đã chi 450k cho ăn uống.',
    'Đây là giao dịch đã ghi hôm qua.',
    'Khoản chi lớn nhất đã được ghi ngày 12/12 là 450k.',
    'Các giao dịch đã được ghi gồm Food và cà phê.',
    'Đã ghi nhận 5 giao dịch trong tháng này.',
    'Tết Nguyên Đán đã được thêm sẵn vào lịch của bạn.',
    'Đã chi 450k cho Food.',
    'Bạn đã lưu 3 sự kiện trong tháng này.',
  ])('accepts "%s"', (answer) => {
    expect(verifyAnswer(answer, summaryEvidence())).toEqual([]);
  });
});

describe('verifyAnswer: whose amount it is', () => {
  function walletEvidence(message = ''): AnswerEvidence {
    const evidence: AnswerEvidence = {
      toolAmounts: [],
      userAmounts: extractVnAmounts(message),
      percents: [],
      entityAmounts: new Map(),
    };
    addToolEvidence(evidence, {
      content: JSON.stringify({
        totalBalance: '12500000.00',
        accounts: [
          { name: 'Ví MoMo', balance: '2500000.00' },
          { name: 'Vietcombank', balance: '10000000.00' },
        ],
      }),
    });
    addToolEvidence(evidence, {
      content: JSON.stringify({
        items: [
          { categoryName: 'Du lịch', plannedAmount: '3000000.00', remaining: '700000.00' },
          { categoryName: 'Khác', plannedAmount: '900000.00', remaining: '900000.00' },
        ],
        goals: [{ name: 'Quỹ du lịch', currentBalance: '6000000.00' }],
      }),
    });
    return evidence;
  }

  it.each([
    'Ví MoMo còn 2,5 triệu, còn Vietcombank có 10 triệu.',
    'Ví MoMo còn 2.500.000đ.\nVietcombank còn 10.000.000đ.',
    'MoMo còn 2,5 triệu; Vietcombank còn 10tr.',
    'Vietcombank có 10 triệu, trong khi MoMo có 2,5 triệu.',
    'Quỹ du lịch đang có 6 triệu.',
    'Du lịch đã chi 2,3 triệu.', // planned minus remaining
    'Tổng số dư của ví MoMo và ngân hàng là 12.500.000đ.',
    'MoMo ít hơn Vietcombank 7,5 triệu.',
    'So với MoMo thì bạn còn 10 triệu ở nơi khác.',
    'Khoản khác còn 6 triệu.',
  ])('accepts "%s"', (answer) => {
    expect(verifyAnswer(answer, walletEvidence())).toEqual([]);
  });

  it.each([
    ['Ví MoMo còn 10.000.000đ.', '10.000.000đ', 'momo'],
    ['Ví MoMo còn 10 triệu, còn Vietcombank có 10 triệu.', '10 triệu', 'momo'],
    ['Vietcombank: 2,5 triệu', '2,5 triệu', 'vietcombank'],
    ['Quỹ Du lịch đang có 3 triệu.', '3 triệu', 'quỹ du lịch'],
  ])('flags "%s"', (answer, excerpt, entity) => {
    const issues = verifyAnswer(answer, walletEvidence());
    expect(issues).toEqual([{ code: 'ENTITY_AMOUNT_MISMATCH', excerpt, entity }]);
    expect(correctionMessage(issues)).toContain(`“${excerpt}” không phải của “${entity}”`);
  });

  it("accepts the user's own figure next to a wallet", () => {
    const evidence = walletEvidence('Chuyển 10 triệu từ MoMo được không?');
    expect(verifyAnswer('Ví MoMo không đủ 10 triệu.', evidence)).toEqual([]);
  });
});

describe('correctionMessage', () => {
  it('quotes each finding and asks for a rewrite', () => {
    const message = correctionMessage([
      { code: 'UNGROUNDED_AMOUNT', excerpt: '2.500.000đ' },
      { code: 'FALSE_WRITE_CLAIM', excerpt: 'Mình đã ghi lại khoản chi' },
      { code: 'UNGROUNDED_PERCENT', excerpt: '40%' },
      { code: 'INTERNAL_LEAK', excerpt: 'get_spending_summary' },
    ]);
    expect(message).toContain('CHƯA được gửi cho người dùng');
    expect(message).toContain('Số tiền “2.500.000đ” không có trong dữ liệu công cụ');
    expect(message).toContain('Tỷ lệ “40%” không có trong dữ liệu công cụ');
    expect(message).toContain('Câu “Mình đã ghi lại khoản chi” sai');
    expect(message).toContain('lộ tên công cụ hoặc JSON nội bộ');
    expect(message).not.toContain('get_spending_summary');
  });
});
