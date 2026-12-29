/**
 * Deterministic evaluator for Milo's final LLM answer, run before it reaches the user:
 * - every money amount must come from this turn's tool data or the user's own message
 *   (an amount rounded to the precision it is written with still counts), or be exactly the sum
 *   or difference of two tool amounts;
 * - an amount said of one wallet, category or fund must not be another one's;
 * - every percentage must be one a tool returned or the user wrote (rounding to one decimal);
 * - Milo must not claim it saved, edited or deleted data: it only proposes, the user confirms;
 * - nor that it prepared a proposal: a proposal tool ends the turn with its own text and card, so
 *   an answer the model wrote itself never has a card to press "Lưu" on;
 * - no internal tool name, `<user_data>` tag or raw JSON may leak.
 * Pure: no Nest/Prisma imports.
 */

import { accountCore, knownAccountName } from './account-alias';

export type AnswerIssueCode =
  | 'UNGROUNDED_AMOUNT'
  | 'UNGROUNDED_PERCENT'
  | 'ENTITY_AMOUNT_MISMATCH'
  | 'FALSE_WRITE_CLAIM'
  | 'UNBACKED_PROPOSAL'
  | 'INTERNAL_LEAK';

/** The figures one turn's answer may cite. */
export interface AnswerEvidence {
  /** From this turn's tool results. */
  toolAmounts: number[];
  /** Written by the user: this message and the memories they saved. */
  userAmounts: number[];
  percents: number[];
  /**
   * What the tools said of each wallet, category or fund, by its lower-case name. Give an empty
   * map to turn that check on.
   */
  entityAmounts?: Map<string, Set<number>>;
}

export interface AnswerIssue {
  code: AnswerIssueCode;
  /** The offending part of the answer, quoted back to the model when it is asked to fix it. */
  excerpt: string;
  /** ENTITY_AMOUNT_MISMATCH: whose amount it is not. */
  entity?: string;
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
  /(?<![\p{L}])(?:mình|milo|em|tôi)\s+(?:đã|vừa)\s+(?:giúp\s+bạn\s+)?(?:lưu|ghi|thêm|tạo|xoá|xóa|sửa|cập\s+nhật|chuyển|nạp|rút|đánh\s+dấu)(?![\p{L}])(?!\s+sẵn)(?:[^.!?\n]|(?<=\d)\.(?=\d)){0,60}?(?:giao\s+dịch|khoản\s+(?:chi|thu)|vào\s+sổ|sổ\s+thu\s+chi|ngân\s+sách|quỹ|mục\s+tiêu|tài\s+khoản|đã\s+mua|sự\s+kiện|vào\s+lịch)/iu;

// The same claim with nobody named, read one sentence at a time (see `impersonalWriteClaim`).
const SENTENCE_END = /[!?;\n]|[.:](?!\d)/;
/** "Xong rồi, đã lưu…": what may come before the claim in its sentence. */
const LEAD_IN =
  /^(?:[^\p{L}\p{N}]|(?:xong|ok|oke|okay|vâng|dạ|rồi|được|tuyệt|vời|nhé|nha|ạ)(?![\p{L}]))+/iu;
/** "Đã lưu giao dịch…", "Vừa thêm vào sổ", "Đã tạo sự kiện thành công". */
const ACTIVE_CLAIM =
  /^(?:đã|vừa)\s+(?:giúp\s+bạn\s+)?(?:lưu(?!\s+ý)|ghi|thêm|tạo|xoá|xóa|sửa|cập\s+nhật|chuyển|nạp|rút)(?![\p{L}])(?!\s+sẵn).{0,60}?(?:giao\s+dịch|khoản\s+(?:chi|thu)|sổ|sự\s+kiện|lịch|lời\s+nhắc|ngân\s+sách|quỹ|mục\s+tiêu)(?![\p{L}])/iu;
/** "Đã lưu rồi nhé", "Đã ghi nhớ": the whole sentence is the claim. */
const SHORT_CLAIM =
  /^(?:đã|vừa)\s+(?:lưu|ghi(?:\s+(?:lại|nhận|nhớ|sổ))?|thêm|tạo|cập\s+nhật)(?:\s+(?:rồi|xong|thành\s+công|cho\s+bạn|giúp\s+bạn|nhé|nha|ạ))*[^\p{L}\p{N}]*$/iu;
/** "Đã ghi nhận 5 giao dịch trong tháng này": a count of what is already in the ledger. */
const COUNTED_HISTORY =
  /^đã\s+ghi(?:\s+nhận)?\s+(?:tổng\s+cộng\s+)?\d+\s+(?:giao\s+dịch|khoản).*(?<![\p{L}])(?:trong|tháng|tuần|năm|quý|kỳ|gần\s+đây)(?![\p{L}])/iu;
/** "Giao dịch đã được ghi vào sổ", not "Các giao dịch đã được ghi…". */
const PASSIVE_CLAIM =
  /(?<!(?:các|những|mọi|\d)\s+)(?:giao\s+dịch|khoản\s+(?:chi|thu)|sự\s+kiện|lời\s+nhắc)(?![\p{L}]).{0,60}?(?<![\p{L}])đã\s+được\s+(?:\p{L}+\s+){0,2}?(?:ghi|lưu|thêm|tạo|cập\s+nhật|xoá|xóa|sửa)(?![\p{L}])(?<after>.*)$/iu;
const DONE_NOW = /vào\s+sổ|thành\s+công/iu;
/** "…đã được ghi hôm qua", "…đã được thêm sẵn": something that was there before this turn. */
const BEFORE_THIS_TURN =
  /(?<![\p{L}])(?:hôm|ngày|trong|từ|tháng|tuần|năm|lúc|trước|sẵn)(?![\p{L}])/iu;

// Remembering is a write too: it only happens when the user approves the proposal.
const MEMORY_CLAIM =
  /(?<![\p{L}])(?:mình|milo|em|tôi)\s+(?:đã|vừa|sẽ)\s+(?:lưu\s+)?ghi\s+nhớ(?![\p{L}])/iu;

// "Mình đã chuẩn bị đề xuất…", "Bạn kiểm tra rồi bấm Lưu": usually copied from an earlier turn.
const PROPOSAL_CLAIM =
  /(?<![\p{L}])(?:đã|vừa)\s+(?:giúp\s+bạn\s+)?(?:chuẩn\s+bị|soạn|lập|tạo|lên)(?:\s+(?:sẵn|xong|cho\s+bạn|một|các|những|\d+))*\s+đề\s+xuất(?![\p{L}])|(?<![\p{L}])(?:kiểm\s+tra|xem)(?:\s+lại)?[^.!?\n]{0,30}?(?<![\p{L}])bấm\s+(?:nút\s+)?[“"*]*Lưu(?![\p{L}])/iu;

const INTERNAL_LEAK =
  /(?:get|compare|propose|simulate|estimate)_[a-z_]+|<\s*\/?\s*user_(?:data|memory)|\{\s*"[A-Za-z_]+"\s*:/;

// "36%", "35,7 %", "12 phần trăm".
const STATED_PERCENT =
  /(?<![\p{L}\p{N}.,])(\d+(?:[.,]\d+)?)\s*(?:%|phần\s+trăm(?![\p{L}\p{N}]))/giu;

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
function evidenceNumbers(value: unknown, out: number[] = []): number[] {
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

/** Percentages written in text, without their sign ("giảm 12,5%" -> 12.5). */
export function statedPercents(text: string): Array<{ excerpt: string; value: number }> {
  return [...text.normalize('NFC').matchAll(STATED_PERCENT)].map((match) => ({
    excerpt: match[0],
    value: Number(match[1]!.replace(',', '.')),
  }));
}

/** Percentages in a tool result: `…Percent` fields and "x%" inside its texts. */
function evidencePercents(value: unknown, out: number[], key = ''): void {
  if (typeof value === 'number' || typeof value === 'string') {
    if (/percent$/i.test(key) && value !== '' && Number.isFinite(Number(value))) {
      out.push(Number(value));
    } else if (typeof value === 'string') {
      out.push(...statedPercents(value).map((stated) => stated.value));
    }
  } else if (Array.isArray(value)) {
    for (const item of value) evidencePercents(item, out, key);
  } else if (value !== null && typeof value === 'object') {
    for (const [name, item] of Object.entries(value)) evidencePercents(item, out, name);
  }
}

/** Fields of a tool result that name a wallet, category or fund. */
const NAME_KEYS = [
  'name',
  'accountName',
  'categoryName',
  'goalName',
  'fromAccount',
  'toAccount',
  'counterpartyName',
];
/** Catch-all categories: "khác" in an answer is usually just the word "other". */
const NOT_AN_ENTITY = new Set(['khác', 'other', 'other income']);

/** "Ví MoMo" -> "momo", as answers write it either way; "Ví chính" keeps its generic word. */
function entityKey(name: string): string {
  const core = accountCore(name);
  return knownAccountName(core) ? core : name.normalize('NFC').trim().toLowerCase();
}

/** Files each amount under every name its object, or one around it, carries. */
function addEntityAmounts(
  value: unknown,
  entities: Map<string, Set<number>>,
  owners: readonly string[] = [],
): void {
  if (Array.isArray(value)) {
    for (const item of value) addEntityAmounts(item, entities, owners);
  } else if (value !== null && typeof value === 'object') {
    const fields = value as Record<string, unknown>;
    const names = NAME_KEYS.flatMap((key) => {
      const name = fields[key];
      return typeof name === 'string' && name.trim() ? [entityKey(name)] : [];
    }).filter((name) => !NOT_AN_ENTITY.has(name));
    const all = [...owners, ...names];
    for (const [key, item] of Object.entries(fields)) {
      if (!NAME_KEYS.includes(key)) addEntityAmounts(item, entities, all);
    }
  } else if (typeof value === 'number' || typeof value === 'string') {
    const amount = value === '' ? NaN : Math.abs(Number(value));
    if (!(amount >= MIN_CHECKED_AMOUNT)) return;
    for (const owner of owners) {
      const amounts = entities.get(owner) ?? new Set<number>();
      entities.set(owner, amounts.add(amount));
    }
  }
}

/** Adds the figures of one tool result (its JSON `content`, fallback text and UI payload). */
export function addToolEvidence(
  evidence: AnswerEvidence,
  result: { content: string; fallbackText?: string; uiPayload?: unknown },
): void {
  let content: unknown = result.content;
  try {
    content = JSON.parse(result.content) as unknown;
  } catch {
    // Plain-text content is read as text.
  }
  for (const source of [content, result.fallbackText, result.uiPayload]) {
    evidenceNumbers(source, evidence.toolAmounts);
    evidencePercents(source, evidence.percents);
  }
  if (evidence.entityAmounts) addEntityAmounts(content, evidence.entityAmounts);
}

/** Exactly `a + b` or `|a - b|` of two different tool amounts, the simplest honest arithmetic. */
function isSumOrDifference(readings: AmountReading[], toolAmounts: readonly number[]): boolean {
  const amounts = [
    ...new Set(toolAmounts.map(Math.abs).filter((amount) => amount >= MIN_CHECKED_AMOUNT)),
  ];
  return readings.some(({ amount }) =>
    amounts.some((a, index) =>
      amounts.slice(index + 1).some((b) => a + b === amount || Math.abs(a - b) === amount),
    ),
  );
}

function isGroundedPercent(value: number, percents: readonly number[]): boolean {
  return percents.some((percent) => {
    const actual = Math.abs(percent);
    return actual === value || Math.round(actual * 10) / 10 === value;
  });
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

const CLAUSE_END = /[!?;\n]|\.(?!\d)|,\s*(?=(?:còn|trong\s+khi|riêng)(?![\p{L}]))/iu;
/** The clause weighs several figures together, so one of them may belong elsewhere. */
const AGGREGATE =
  /(?<![\p{L}])(?:tổng|cộng|chênh\s+lệch|(?:nhiều|ít|cao|thấp)\s+hơn|so\s+với)(?![\p{L}])/iu;

/** The names a clause mentions; "quỹ du lịch" is not also the category "du lịch". */
function entitiesIn(clause: string, namesLongestFirst: readonly string[]): string[] {
  let rest = clause.toLowerCase();
  return namesLongestFirst.filter((name) => {
    const at = new RegExp(
      `(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
      'gu',
    );
    if (!at.test(rest)) return false;
    rest = rest.replace(at, '|');
    return true;
  });
}

/** Amounts a clause gives to the only entity it names although the tools gave them to another. */
function entityMismatches(text: string, evidence: AnswerEvidence): AnswerIssue[] {
  const { entityAmounts, userAmounts } = evidence;
  if (!entityAmounts || entityAmounts.size < 2) return [];
  const names = [...entityAmounts.keys()].sort((a, b) => b.length - a.length);
  return text.split(CLAUSE_END).flatMap((clause) => {
    const [entity, second] = entitiesIn(clause, names);
    if (!entity || second || AGGREGATE.test(clause)) return [];
    const own = [...entityAmounts.get(entity)!];
    return statedAmounts(clause).flatMap(({ excerpt, readings }): AnswerIssue[] => {
      if (isGrounded(readings, [...own, ...userAmounts])) return [];
      if (isSumOrDifference(readings, own)) return [];
      const isAnothers = names.some((name) => isGrounded(readings, [...entityAmounts.get(name)!]));
      return isAnothers ? [{ code: 'ENTITY_AMOUNT_MISMATCH', excerpt, entity }] : [];
    });
  });
}

/** A sentence claiming something was just saved without saying who did it. */
function impersonalWriteClaim(text: string): string | null {
  for (const raw of text.split(SENTENCE_END)) {
    const sentence = raw.replace(LEAD_IN, '').trim();
    if (COUNTED_HISTORY.test(sentence)) continue;
    const claim = ACTIVE_CLAIM.exec(sentence) ?? SHORT_CLAIM.exec(sentence);
    if (claim) return claim[0];
    const passive = PASSIVE_CLAIM.exec(sentence);
    const after = passive?.groups?.after ?? '';
    if (passive && (DONE_NOW.test(after) || !BEFORE_THIS_TURN.test(after))) return passive[0];
  }
  return null;
}

export function verifyAnswer(answer: string, evidence: AnswerEvidence): AnswerIssue[] {
  const text = answer.normalize('NFC');
  const issues: AnswerIssue[] = [];
  const seen = new Set<string>();
  const cited = [...evidence.toolAmounts, ...evidence.userAmounts];
  for (const { excerpt, readings } of statedAmounts(text)) {
    if (seen.has(excerpt) || isGrounded(readings, cited)) continue;
    if (isSumOrDifference(readings, evidence.toolAmounts)) continue;
    seen.add(excerpt);
    issues.push({ code: 'UNGROUNDED_AMOUNT', excerpt });
  }
  for (const { excerpt, value } of statedPercents(text)) {
    if (seen.has(excerpt) || isGroundedPercent(value, evidence.percents)) continue;
    seen.add(excerpt);
    issues.push({ code: 'UNGROUNDED_PERCENT', excerpt });
  }
  issues.push(...entityMismatches(text, evidence));
  const claim =
    WRITE_CLAIM.exec(text)?.[0] ?? MEMORY_CLAIM.exec(text)?.[0] ?? impersonalWriteClaim(text);
  if (claim) issues.push({ code: 'FALSE_WRITE_CLAIM', excerpt: claim });
  const proposal = PROPOSAL_CLAIM.exec(text);
  if (proposal) issues.push({ code: 'UNBACKED_PROPOSAL', excerpt: proposal[0] });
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
  const percents = issues.filter((issue) => issue.code === 'UNGROUNDED_PERCENT');
  if (percents.length > 0) {
    lines.push(
      `- Tỷ lệ ${percents.map((issue) => quote(issue.excerpt)).join(', ')} không có trong dữ liệu công cụ. Chỉ trích đúng tỷ lệ công cụ trả về, nếu không có thì bỏ tỷ lệ đó đi.`,
    );
  }
  for (const { code, entity, excerpt } of issues) {
    if (code !== 'ENTITY_AMOUNT_MISMATCH' || !entity) continue;
    lines.push(
      `- Số tiền ${quote(excerpt)} không phải của ${quote(entity)} mà của mục khác trong dữ liệu công cụ. Đọc lại đúng số liệu của ${quote(entity)}.`,
    );
  }
  const claim = issues.find((issue) => issue.code === 'FALSE_WRITE_CLAIM');
  if (claim) {
    lines.push(
      `- Câu ${quote(claim.excerpt)} sai: Milo chưa ghi hay sửa gì. Milo chỉ tạo đề xuất bằng công cụ đề xuất, người dùng tự bấm Lưu.`,
    );
  }
  const unbacked = issues.find((issue) => issue.code === 'UNBACKED_PROPOSAL');
  if (unbacked) {
    lines.push(
      `- Câu ${quote(unbacked.excerpt)} sai: lượt này chưa có đề xuất nào nên người dùng không có nút Lưu. Muốn ghi thì phải gọi công cụ đề xuất ngay bây giờ, kể cả khi yêu cầu giống lượt trước.`,
    );
  }
  if (issues.some((issue) => issue.code === 'INTERNAL_LEAK')) {
    lines.push('- Câu trả lời lộ tên công cụ hoặc JSON nội bộ; hãy diễn đạt bằng lời tự nhiên.');
  }
  lines.push('Hãy viết lại câu trả lời cuối cùng, hoặc gọi công cụ phù hợp.');
  return lines.join('\n');
}
