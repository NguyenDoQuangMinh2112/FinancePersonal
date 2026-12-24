/**
 * Deterministic evaluator for Milo's final LLM answer, run before it reaches the user:
 * - every money amount must come from this turn's tool data or the user's own message
 *   (an amount rounded to the precision it is written with still counts);
 * - Milo must not claim it saved, edited or deleted data: it only proposes, the user confirms;
 * - no internal tool name, `<user_data>` tag or raw JSON may leak.
 * Pure: no Nest/Prisma imports.
 */

export type AnswerIssueCode = 'UNGROUNDED_AMOUNT' | 'FALSE_WRITE_CLAIM' | 'INTERNAL_LEAK';

export interface AnswerIssue {
  code: AnswerIssueCode;
  /** The offending part of the answer, quoted back to the model when it is asked to fix it. */
  excerpt: string;
}

/** One reading of a written amount: its value and the unit of its last written digit. */
interface AmountReading {
  amount: number;
  precision: number;
}

interface StatedAmount {
  excerpt: string;
  readings: AmountReading[];
}

// A number followed by a money unit; bare numbers ("3 giao dịch", "45%") are never amounts.
// Thousands may be grouped with dots, commas or (no-break) spaces: models write "1 250 000 ₫".
const STATED_AMOUNT =
  /(?<![\p{L}\p{N}.,])(\d{1,3}(?:[., \u00A0\u202F]\d{3})+|\d+(?:[.,]\d+)?)\s*(nghìn|ngàn|triệu|tỷ|tỉ|tr|k|đồng|vnđ|vnd|đ|₫)(?![\p{L}\p{N}])/giu;
const GROUPED = /^\d{1,3}(?:[., \u00A0\u202F]\d{3})+$/;

// Milo (not the user) saying it wrote something: "Mình đã ghi lại khoản chi 50k", "Milo vừa lưu
// giao dịch". Stays within one sentence; a dot between digits ("450.000đ") is not a sentence end.
const WRITE_CLAIM =
  /(?<![\p{L}])(?:mình|milo|em|tôi)\s+(?:đã|vừa)\s+(?:giúp\s+bạn\s+)?(?:lưu|ghi|thêm|tạo|xoá|xóa|sửa|cập\s+nhật|chuyển|nạp|rút|đánh\s+dấu)(?![\p{L}])(?:[^.!?\n]|(?<=\d)\.(?=\d)){0,60}?(?:giao\s+dịch|khoản\s+(?:chi|thu)|vào\s+sổ|sổ\s+thu\s+chi|ngân\s+sách|quỹ|mục\s+tiêu|tài\s+khoản|đã\s+mua)/iu;

const INTERNAL_LEAK =
  /(?:get|compare|propose|simulate|estimate)_[a-z_]+|<\s*\/?\s*user_data|\{\s*"[A-Za-z_]+"\s*:/;

/** Amounts under 1.000đ are noise in a VND answer ("3 đồng hồ"), never checked. */
const MIN_CHECKED_AMOUNT = 1_000;

function unitScale(unit: string): number | null {
  const lower = unit.toLowerCase();
  if (lower === 'k' || lower === 'nghìn' || lower === 'ngàn') return 1_000;
  if (lower === 'tr' || lower === 'triệu') return 1_000_000;
  if (lower === 'tỷ' || lower === 'tỉ') return 1_000_000_000;
  return null; // đ, đồng, VND, ₫
}

/** "450.000" is read to 2+ significant digits: its trailing zeros are rounding, not exactness. */
function wholePrecision(digits: string): number {
  const trailingZeros = digits.length - digits.replace(/0+$/, '').length;
  return 10 ** Math.max(0, Math.min(trailingZeros, digits.length - 2));
}

function readingsOf(raw: string, unit: string): AmountReading[] {
  const scale = unitScale(unit);
  if (GROUPED.test(raw)) {
    const digits = raw.replace(/\D/g, '');
    if (scale === null) return [{ amount: Number(digits), precision: wholePrecision(digits) }];
    const readings = [{ amount: Number(digits) * scale, precision: scale }];
    // "1,250 triệu": a single dot or comma may also be the decimal mark.
    if (/^\d+[.,]\d{3}$/.test(raw)) {
      readings.push({
        amount: Math.round(Number(raw.replace(',', '.')) * scale),
        precision: scale / 1_000,
      });
    }
    return readings;
  }
  const [whole = '0', fraction = ''] = raw.split(/[.,]/);
  const value = Number(`${whole}.${fraction || '0'}`);
  if (scale === null) {
    return [
      { amount: value, precision: fraction ? 10 ** -fraction.length : wholePrecision(whole) },
    ];
  }
  return [{ amount: Math.round(value * scale), precision: scale / 10 ** fraction.length }];
}

/** Money amounts written in Vietnamese text ("1.250.000đ", "1,25 triệu", "450k"). */
export function statedAmounts(text: string): StatedAmount[] {
  const found: StatedAmount[] = [];
  for (const match of text.normalize('NFC').matchAll(STATED_AMOUNT)) {
    const [excerpt, raw, unit] = match;
    if (!raw || !unit) continue;
    const readings = readingsOf(raw, unit);
    if (readings.some((reading) => reading.amount >= MIN_CHECKED_AMOUNT)) {
      found.push({ excerpt, readings });
    }
  }
  return found;
}

/**
 * Every number a tool result offers as evidence: JSON numbers, numeric strings ("450000.00")
 * and amounts written inside its text fields (`suggestedReply`, fallback text).
 */
export function evidenceNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === 'number') {
    if (Number.isFinite(value)) out.push(value);
  } else if (typeof value === 'string') {
    if (/^-?\d+(?:\.\d+)?$/.test(value.trim())) {
      out.push(Number(value));
    } else {
      for (const stated of statedAmounts(value)) {
        out.push(...stated.readings.map((reading) => reading.amount));
      }
    }
  } else if (Array.isArray(value)) {
    for (const item of value) evidenceNumbers(item, out);
  } else if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) evidenceNumbers(item, out);
  }
  return out;
}

/** Evidence from a tool's JSON `content` string (plain text when it is not JSON). */
export function evidenceFromToolContent(content: string, out: number[] = []): number[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content) as unknown;
  } catch {
    parsed = content;
  }
  return evidenceNumbers(parsed, out);
}

/** Rounded to its written precision, or truncated ("hơn 2 triệu"), the amount matches. */
function isGrounded(readings: AmountReading[], evidence: readonly number[]): boolean {
  return readings.some(({ amount, precision }) =>
    evidence.some((value) => {
      const actual = Math.abs(value);
      return actual >= amount - precision / 2 && actual < amount + precision;
    }),
  );
}

export function verifyAnswer(answer: string, evidence: readonly number[]): AnswerIssue[] {
  const text = answer.normalize('NFC');
  const issues: AnswerIssue[] = [];
  const seen = new Set<string>();
  for (const stated of statedAmounts(text)) {
    if (seen.has(stated.excerpt) || isGrounded(stated.readings, evidence)) continue;
    seen.add(stated.excerpt);
    issues.push({ code: 'UNGROUNDED_AMOUNT', excerpt: stated.excerpt });
  }
  const claim = WRITE_CLAIM.exec(text);
  if (claim) issues.push({ code: 'FALSE_WRITE_CLAIM', excerpt: claim[0] });
  const leak = INTERNAL_LEAK.exec(text);
  if (leak) issues.push({ code: 'INTERNAL_LEAK', excerpt: leak[0] });
  return issues;
}

function quote(excerpt: string): string {
  return `“${excerpt.replace(/\s+/g, ' ').replace(/[“”"]/g, '').trim().slice(0, 80)}”`;
}

/** The one-time feedback sent back to the model when its answer fails the check. */
export function correctionMessage(issues: readonly AnswerIssue[]): string {
  const lines = [
    '[Kiểm tra tự động của FinMate] Câu trả lời vừa rồi CHƯA được gửi cho người dùng vì:',
  ];
  const amounts = issues.filter((issue) => issue.code === 'UNGROUNDED_AMOUNT');
  if (amounts.length > 0) {
    lines.push(
      `- Số tiền ${amounts.map((issue) => quote(issue.excerpt)).join(', ')} không có trong dữ liệu công cụ của lượt này. Chỉ dùng đúng số liệu công cụ trả về (gọi công cụ nếu còn thiếu); không tự cộng, trừ hay ước lượng.`,
    );
  }
  const claim = issues.find((issue) => issue.code === 'FALSE_WRITE_CLAIM');
  if (claim) {
    lines.push(
      `- Câu ${quote(claim.excerpt)} sai: Milo chưa ghi hay sửa gì. Milo chỉ tạo đề xuất bằng công cụ đề xuất, người dùng tự bấm Lưu.`,
    );
  }
  if (issues.some((issue) => issue.code === 'INTERNAL_LEAK')) {
    lines.push('- Câu trả lời lộ tên công cụ hoặc JSON nội bộ; hãy diễn đạt bằng lời tự nhiên.');
  }
  lines.push('Hãy viết lại câu trả lời cuối cùng, hoặc gọi công cụ phù hợp.');
  return lines.join('\n');
}
