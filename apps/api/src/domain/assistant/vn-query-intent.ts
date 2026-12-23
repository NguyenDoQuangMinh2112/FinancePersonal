/**
 * Deterministic Vietnamese lookup-intent detection shared by the rules
 * fallback, dynamic tool selection, and agent-loop hints.
 *
 * All functions expect text normalized with `normalizeVnText()` (lowercase,
 * accent-stripped, single-spaced). Keeping this pure avoids circular imports
 * between the assistant modules and the domain parser.
 */

function hasPhrase(normalized: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?![a-z0-9])`).test(normalized);
}

function hasAnyPhrase(normalized: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) => hasPhrase(normalized, phrase));
}

/**
 * Any question/read intent. When a message contains one of these phrases
 * together with an amount (e.g. "Tháng này 1 triệu tôi dùng cho việc gì"),
 * Milo must look data up instead of proposing a new transaction.
 */
const LOOKUP_INTENT_PHRASES = [
  'bao nhieu',
  'bao gio',
  // "đội nào vô địch World Cup 2022", "khoản nào": a which-question, not a capture.
  'nao',
  'tieu gi',
  'chi gi',
  'tieu nhung gi',
  'chi nhung gi',
  'giao dich gi',
  'nhung khoan gi',
  'mua gi',
  'chi vao dau',
  'tieu vao dau',
  'danh sach giao dich',
  'tong chi',
  'tong thu',
  'thu nhap',
  'thong ke',
  'bao cao',
  'so sanh',
  'so voi',
  'so du',
  'tai khoan',
  'ngan sach',
  'han muc',
  'su kien',
  'sinh nhat',
  'ky niem',
  'sap toi',
  'sap den',
  'muc tieu',
  'tiet kiem',
  'danh sach',
  'uu tien',
  'anh huong',
  'uoc tinh',
  'neu mua',
  'co nen mua',
  'mua duoc khong',
  'con bao nhieu',
  'dung cho viec gi',
  'dung de lam gi',
  'dung vao viec gi',
  'dung cho cai gi',
  'dung vao cai gi',
  'dung lam gi',
  'dung de chi',
  'dung vao dau',
  'dung cho gi',
  'dung de gi',
  'tieu vao viec gi',
  'chi vao viec gi',
  'tieu de lam gi',
  'chi de lam gi',
];

/** Questions asking what a specific amount was spent on. */
const AMOUNT_LOOKUP_PHRASES = [
  'tieu gi',
  'chi gi',
  'tieu nhung gi',
  'chi nhung gi',
  'giao dich gi',
  'nhung khoan gi',
  'chi vao dau',
  'tieu vao dau',
  'dung cho viec gi',
  'dung de lam gi',
  'dung vao viec gi',
  'dung cho cai gi',
  'dung vao cai gi',
  'dung lam gi',
  'dung de chi',
  'dung vao dau',
  'dung cho gi',
  'dung de gi',
  'tieu vao viec gi',
  'chi vao viec gi',
  'tieu de lam gi',
  'chi de lam gi',
];

/**
 * Covers flexible wording such as "dùng cho việc gì", "dùng để làm gì",
 * "dùng vào cái gì", "chi để làm gì" without listing every combination.
 */
const AMOUNT_LOOKUP_PATTERN =
  /(?:^|[^a-z0-9])(?:dung|tieu|chi)\s+(?:(?:cho|de|vao|lam)\s+){0,2}(?:(?:viec|cai)\s+)?gi(?![a-z0-9])/;

export function hasVnLookupIntent(normalized: string): boolean {
  return hasAnyPhrase(normalized, LOOKUP_INTENT_PHRASES) || AMOUNT_LOOKUP_PATTERN.test(normalized);
}

export function hasVnAmountLookupIntent(normalized: string): boolean {
  return hasAnyPhrase(normalized, AMOUNT_LOOKUP_PHRASES) || AMOUNT_LOOKUP_PATTERN.test(normalized);
}
