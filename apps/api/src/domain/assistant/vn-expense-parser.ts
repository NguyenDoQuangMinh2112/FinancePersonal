import type { MiloMood } from '@finmate/contracts';

/**
 * Deterministic Vietnamese expense/income parsing — the VN pre-processor
 * (amount/date normalization, always run before any LLM call) and the
 * zero-cost `rules` fallback step of the LLM gateway. Pure, no Nest/Prisma
 * imports, ported from apps/web/src/features/assistant/capture-parser.ts and
 * adapted to resolve the real seeded category names
 * (packages/contracts/src/auth.ts DEFAULT_CATEGORY_SEEDS) instead of
 * placeholder ids.
 */

export interface VnExpenseParseResult {
  isTransaction: boolean;
  type?: 'INCOME' | 'EXPENSE';
  amount?: number;
  /** YYYY-MM-DD in the caller's local calendar. */
  transactionDate?: string;
  description?: string;
  categoryName?: string;
  confidence?: number;
  warnings: string[];
  replyVi: string;
  miloMood: MiloMood;
}

// Unit words also match typed without diacritics ("15 trieu", "2 cu", "30 nghin"); not bare
// "dong", which is just as often "đóng" (pay): "thang 12 dong tien nha".
const AMOUNT_PATTERN =
  /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(nghìn|nghin|ngàn|ngan|triệu|trieu|tỷ|ty|tỉ|ti|vnd|đồng|củ|cu|cành|xị|chai|tr|k|đ|d)?(\s*(?:rưỡi|ruoi))?(?![\p{L}\p{N}])/giu;

/** Chat shorthand with the unit letter wedged between two digit groups: "1m5" = 1.5 triệu, "1k5" = 1500. */
const SHORTHAND_AMOUNT_PATTERN = /(\d+)(m|k)(\d)(?![\p{L}\p{N}])/giu;

/** What a loose number after "2 triệu" counts when it is not the rest of the amount. */
const NOT_AN_AMOUNT_TAIL =
  /^\s*(?:[/%:-]\s*\d|(?:ngay|thang|tuan|nam|gio|phut|lan|nguoi|dua|ban|be|con|ly|coc|cai|chiec|hop|goi|kg|g|ki|ky|can|lit|qua|bat|to|suat|phan|lon|cuon|doi|tui|ve|dem|mon|chai|bao|thung|cay|bo|trieu|tr|ty|ti|cu|dong|d|vnd)(?![a-z0-9]))/;

/**
 * One amount written in two parts: "1 củ 5" = 1.500.000, "2tr3" = 2.300.000, "2tr35" = 2.350.000,
 * "1 triệu 200" and "1 triệu 200k" = 1.200.000, "1 tỷ 200 triệu".
 */
const COMPOUND_AMOUNT_PATTERN =
  /(?<![\p{L}\p{N}.,])(\d+)\s*(triệu|trieu|tỷ|ty|tỉ|ti|củ|cu|chai|tr)(\s*)(\d{1,3})(?:\s*(nghìn|nghin|ngàn|ngan|cành|triệu|trieu|tr|k))?(?![\p{L}\p{N}]|[.,]\d)/giu;

const DIGIT_WORDS: Record<string, number> = {
  một: 1,
  mot: 1,
  mốt: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  bon: 4,
  tư: 4,
  năm: 5,
  nam: 5,
  lăm: 5,
  sáu: 6,
  sau: 6,
  bảy: 7,
  bẩy: 7,
  bay: 7,
  tám: 8,
  tam: 8,
  chín: 9,
  chin: 9,
};
const DIGIT_WORD = Object.keys(DIGIT_WORDS).join('|');
const NUMBER_WORD = `${DIGIT_WORD}|mười|muoi|mươi|chục|chuc|trăm|tram|linh|lẻ|\\d{1,3}(?=\\s+(?:trăm|tram|chục|chuc)(?!\\p{L}))`;

/** "hai trăm nghìn", "một triệu rưỡi", "hai triệu năm trăm nghìn", "2 trăm nghìn". */
const WORD_AMOUNT_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])((?:(?:${NUMBER_WORD})\\s+)+)(nghìn|nghin|ngàn|ngan|triệu|trieu|tỷ|tỉ|củ)` +
    `(?:\\s+(?:(rưỡi|ruoi)|((?:(?:${NUMBER_WORD})\\s+)+)(nghìn|nghin|ngàn|ngan|triệu|trieu)|(${DIGIT_WORD})))?(?![\\p{L}\\p{N}])`,
  'giu',
);

const DATE_PATTERN =
  /(?<![\p{L}])(sáng hôm nay|sáng nay|trưa nay|chiều nay|tối nay|hôm nay|sáng mai|chiều mai|ngày mai|tối qua|hôm qua|hôm kia|sang hom nay|sang nay|trua nay|chieu nay|toi nay|hom nay|sang mai|chieu mai|ngay mai|toi qua|hom qua|hom kia|(?<!(?:ăn|an|bữa|bua)\s)(?:sáng|trưa|chiều|tối|sang|trua|chieu|toi))(?![\p{L}])/giu;

/** Keyword groups mapped to the real seeded category names (auth.ts DEFAULT_CATEGORY_SEEDS). */
const EXPENSE_KEYWORDS: ReadonlyArray<{ categoryName: string; keywords: ReadonlyArray<string> }> = [
  {
    categoryName: 'Utilities',
    keywords: [
      'tien dien',
      'tien nuoc',
      'hoa don',
      'internet',
      'wifi',
      'truyen hinh',
      'gas',
      'bill',
    ],
  },
  {
    categoryName: 'Transportation',
    keywords: [
      'grab',
      'taxi',
      'uber',
      'gojek',
      'xang',
      'do xang',
      'gui xe',
      've xe',
      'di chuyen',
      'di lai',
      'giao hang',
      'ship',
      'bus',
      'xe om',
    ],
  },
  {
    categoryName: 'Entertainment',
    keywords: [
      'di choi',
      'xem phim',
      'phim',
      'karaoke',
      'game',
      'du lich',
      'giai tri',
      'bowling',
      'concert',
    ],
  },
  {
    categoryName: 'Healthcare',
    keywords: [
      'thuoc',
      'kham benh',
      'benh vien',
      'phong gym',
      'gym',
      'yoga',
      'bac si',
      'nha khoa',
      'suc khoe',
      // Martial arts map to Healthcare like gym/yoga (no dedicated sports
      // category exists). Avoid the bare "vo": accent-stripped Vietnamese
      // collides with "vợ" (wife) and "vô", causing false matches.
      'hoc vo',
      'hoc vo thuat',
      'vo thuat',
      'tap vo',
      'luyen vo',
      'mon vo',
      'lop vo',
      'vo co truyen',
      'karate',
      'taekwondo',
      'boxing',
      'vovinam',
      'judo',
      'aikido',
      'muay thai',
      'kickboxing',
      'kung fu',
      'wushu',
    ],
  },
  {
    categoryName: 'Shopping',
    keywords: [
      'mua sam',
      'quan ao',
      'giay',
      'dep',
      'my pham',
      'son',
      'nuoc hoa',
      'do dung',
      'shop',
      'lazada',
      'shopee',
      'tiki',
      'dien thoai',
      'tai nghe',
      'qua',
    ],
  },
  // shortcut: no dedicated housing/education category in DEFAULT_CATEGORY_SEEDS; nearest fit is Personal.
  {
    categoryName: 'Personal',
    keywords: [
      'tien tro',
      'tien nha',
      'thue nha',
      'tien phong',
      'thue phong',
      'nha tro',
      'o tro',
      'rent',
      'hoc phi',
      'khoa hoc',
      'hoc them',
      'dai hoc',
      'chung chi',
      'sach vo',
      'sach',
      'but',
      'truong',
    ],
  },
  {
    categoryName: 'Food',
    keywords: [
      'an sang',
      'an trua',
      'an toi',
      'an',
      'pho',
      'com',
      'bun',
      'mi',
      'banh mi',
      'ca phe',
      'cafe',
      'coffee',
      'tra sua',
      'nuoc',
      'bia',
      'nhau',
      'cho',
      'sieu thi',
      'thuc pham',
      'trai cay',
      'hoa qua',
      'rau',
      'thit',
      'trung',
      'snack',
      'banh',
      'sua',
    ],
  },
];

const GREETING_KEYWORDS: ReadonlyArray<string> = [
  'xin chao',
  'chao milo',
  'chao ban',
  'chao',
  'hello',
  'hi',
  'hey',
  'alo',
  'milo oi',
];

const INCOME_KEYWORDS: ReadonlyArray<{ categoryName: string; keywords: ReadonlyArray<string> }> = [
  { categoryName: 'Salary', keywords: ['nhan luong', 'tien luong', 'luong', 'salary', 'payroll'] },
  { categoryName: 'Bonus', keywords: ['thuong', 'bonus', 'hoa hong'] },
  {
    categoryName: 'Other Income',
    keywords: [
      'thu nhap',
      'duoc tang',
      'tien lai',
      'lai suat',
      'hoan tien',
      'ban hang',
      'ban duoc',
      'refund',
      'income',
    ],
  },
];

/** Lowercase without diacritics; spacing stays as typed. */
function foldText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function toSearchText(input: string): string {
  return foldText(input).replace(/\s+/g, ' ').trim();
}

function includesPhrase(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(text);
}

function includesAnyPhrase(text: string, phrases: ReadonlyArray<string>): boolean {
  return phrases.some((phrase) => includesPhrase(text, phrase));
}

function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftDate(date: Date, days: number): string {
  const shifted = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  return toDateKey(shifted);
}

function resolveTransactionDate(searchText: string, base: Date): string {
  if (includesAnyPhrase(searchText, ['hom kia', 'hôm kia'])) return shiftDate(base, -2);
  if (includesAnyPhrase(searchText, ['hom qua', 'hôm qua', 'toi qua', 'tối qua']))
    return shiftDate(base, -1);
  if (
    includesAnyPhrase(searchText, [
      'ngay mai',
      'ngày mai',
      'sang mai',
      'sáng mai',
      'chieu mai',
      'chiều mai',
    ])
  ) {
    return shiftDate(base, 1);
  }
  return toDateKey(base);
}

type AmountUnit = 'k' | 'million' | 'billion' | 'currency' | 'none';

function classifyUnit(rawUnit: string | undefined): AmountUnit {
  if (!rawUnit) return 'none';
  const unit = toSearchText(rawUnit);
  // "cành" = 1.000đ (slang for nghìn); "củ"/"chai" = 1.000.000đ (slang for triệu) — distinct words.
  if (unit === 'k' || unit === 'nghin' || unit === 'ngan' || unit === 'canh' || unit === 'xi') {
    return 'k';
  }
  if (unit === 'tr' || unit === 'trieu' || unit === 'cu' || unit === 'chai') return 'million';
  if (unit === 'ty' || unit === 'ti') return 'billion';
  if (unit === 'd' || unit === 'vnd' || unit === 'dong') return 'currency';
  return 'none';
}

const UNIT_VALUES: Record<Exclude<AmountUnit, 'none' | 'currency'>, number> = {
  k: 1_000,
  million: 1_000_000,
  billion: 1_000_000_000,
};

function parseAmountMatch(
  rawNumber: string,
  rawUnit: string | undefined,
  hasHalf = false,
): { amount: number; warning?: string } {
  const unit = classifyUnit(rawUnit);
  const isGrouped = /^\d{1,3}(?:[.,]\d{3})+$/.test(rawNumber);
  const numericValue = isGrouped
    ? Number(rawNumber.replace(/[.,]/g, ''))
    : Number(rawNumber.replace(',', '.'));

  if (!Number.isFinite(numericValue) || numericValue <= 0) return { amount: 0 };

  let scaled = numericValue;
  // "5 xị" is 500.000đ (one xị is 100.000đ), but nobody means 5 triệu by "50 xị": that is 50.000đ.
  if (rawUnit?.toLowerCase() === 'xị' && numericValue < 10) scaled = numericValue * 100_000;
  else if (unit === 'k') scaled = numericValue * 1_000;
  else if (unit === 'million') scaled = numericValue * 1_000_000;
  else if (unit === 'billion') scaled = numericValue * 1_000_000_000;

  // "rưỡi" (and a half) only makes sense once a scaling unit is known.
  if (hasHalf && (unit === 'k' || unit === 'million' || unit === 'billion')) {
    scaled += UNIT_VALUES[unit] / 2;
  }

  if (scaled < 1_000 && unit !== 'billion') {
    const needsClarification = unit === 'none' || unit === 'currency';
    if (needsClarification) {
      const fallback = scaled * 1_000;
      return {
        amount: Math.round(fallback),
        warning: `Số tiền "${rawNumber}" chưa rõ đơn vị nên tạm tính là ${new Intl.NumberFormat('vi-VN').format(fallback)}đ.`,
      };
    }
  }
  return { amount: Math.round(scaled) };
}

interface ExtractedAmount {
  amount: number;
  warning?: string;
  index: number;
  length: number;
}

function overlaps(a: { index: number; length: number }, index: number, length: number): boolean {
  return index < a.index + a.length && a.index < index + length;
}

function scaleOf(rawUnit: string): number {
  const unit = classifyUnit(rawUnit);
  return unit === 'none' || unit === 'currency' ? 1 : UNIT_VALUES[unit];
}

/** "2tr3", "1 củ 5", "1 triệu 200k"; null when the second number is not part of the amount. */
function compoundAmount(match: RegExpExecArray, clause: string): number | null {
  const [full, whole = '', unit = '', gap = '', tail = '', tailUnit] = match;
  const base = scaleOf(unit);
  if (tailUnit) {
    const tailScale = scaleOf(tailUnit);
    return tailScale < base ? Number(whole) * base + Number(tail) * tailScale : null;
  }
  if (NOT_AN_AMOUNT_TAIL.test(foldText(clause.slice(match.index + full.length)))) return null;
  // "2 triệu 35": two loose digits after a space could be anything.
  if (gap && tail.length === 2) return null;
  return Number(whole) * base + (Number(tail) * base) / 10 ** tail.length;
}

/** "hai trăm năm mươi" = 250; null for words that do not make one number ("ba hai trăm"). */
function wordsToNumber(words: readonly string[]): number | null {
  let total = 0;
  let digit: number | null = null;
  let lastScale = 1_000;
  let linked = false;
  for (const word of words) {
    const plain = foldText(word);
    const scale = plain === 'tram' ? 100 : ['muoi', 'chuc'].includes(plain) ? 10 : null;
    if (plain === 'linh' || plain === 'le') {
      if (digit !== null || lastScale !== 100) return null;
      linked = true;
    } else if (scale === null) {
      const value = DIGIT_WORDS[word] ?? (/^\d+$/.test(word) ? Number(word) : null);
      if (value === null || digit !== null) return null;
      digit = value;
    } else {
      // Only "mười" (ten) stands without a digit before it.
      if (scale >= lastScale || (digit === null && word !== 'mười' && word !== 'muoi')) return null;
      total += (digit ?? 1) * scale;
      digit = null;
      lastScale = scale;
    }
  }
  if (digit !== null) {
    // "một trăm hai nghìn" is 102.000 or 120.000 depending on who says it.
    if (lastScale === 100 && !linked) return null;
    total += digit;
  } else if (linked) {
    return null;
  }
  return total > 0 ? total : null;
}

/** An amount spelled out; leading words that belong to the sentence ("cho ba hai trăm") are dropped. */
function wordAmount(match: RegExpExecArray, clause: string): ExtractedAmount | null {
  const [full, head = '', unit = '', half, tail, tailUnit, tailDigit] = match;
  const words = head.toLowerCase().trim().split(/\s+/);
  const base = scaleOf(unit);
  for (let skipped = 0; skipped < words.length; skipped += 1) {
    const value = wordsToNumber(words.slice(skipped));
    if (value === null) continue;
    const start = new RegExp(`^(?:\\S+\\s+){${skipped}}`, 'u').exec(full)?.[0].length ?? 0;
    const index = match.index + start;
    let amount = value * base;
    let length = full.length - start;
    if (half) {
      amount += base / 2;
    } else if (tail && tailUnit) {
      const rest = wordsToNumber(tail.toLowerCase().trim().split(/\s+/));
      const tailScale = scaleOf(tailUnit);
      if (rest === null || tailScale >= base) return null;
      amount += rest * tailScale;
    } else if (tailDigit) {
      // "một triệu hai" = 1.200.000, but "một triệu hai người" is a count of people.
      if (NOT_AN_AMOUNT_TAIL.test(foldText(clause.slice(match.index + full.length)))) {
        length -= tailDigit.length;
      } else {
        amount += ((DIGIT_WORDS[tailDigit.toLowerCase()] ?? 0) * base) / 10;
      }
    }
    return { amount, index, length };
  }
  return null;
}

/** Every distinct amount found in the text, in reading order — used to detect ambiguous multi-amount messages. */
function extractAllAmounts(clause: string): ExtractedAmount[] {
  const results: ExtractedAmount[] = [];

  for (const compound of clause.matchAll(COMPOUND_AMOUNT_PATTERN)) {
    const amount = compoundAmount(compound, clause);
    if (amount) results.push({ amount, index: compound.index, length: compound[0].length });
  }
  for (const spelled of clause.matchAll(WORD_AMOUNT_PATTERN)) {
    const found = wordAmount(spelled, clause);
    if (found) results.push(found);
  }

  SHORTHAND_AMOUNT_PATTERN.lastIndex = 0;
  let shorthandMatch: RegExpExecArray | null;
  while ((shorthandMatch = SHORTHAND_AMOUNT_PATTERN.exec(clause)) !== null) {
    const [full, whole, unitLetter, frac] = shorthandMatch;
    const amount = Math.round(
      Number(`${whole}.${frac}`) * (unitLetter?.toLowerCase() === 'm' ? 1_000_000 : 1_000),
    );
    if (amount > 0) {
      results.push({ amount, index: shorthandMatch.index, length: full.length });
    }
  }

  AMOUNT_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = AMOUNT_PATTERN.exec(clause)) !== null) {
    const [full, rawNumber, rawUnit, half] = match;
    if (!rawNumber) continue;
    if (results.some((r) => overlaps(r, match!.index, full.length))) continue;
    // Day/month durations ("3 ngày trước", "2 tuần qua") and slashed dates
    // ("20/12") are calendar references, never money amounts.
    const matchIndex = match.index;
    const nextChar = clause[matchIndex + full.length];
    const afterText = toSearchText(clause.slice(matchIndex + full.length));
    if (clause[matchIndex - 1] === '/' || nextChar === '/') continue;
    if (/^(?:ngay|thang|tuan|nam)(?![a-z0-9])/.test(afterText)) continue;
    // Numbers in a formula ("x^2 + 2x + 1 = 0") are not money.
    if (!rawUnit && (clause[matchIndex - 1] === '^' || afterText.startsWith('='))) continue;
    // A bare number after a calendar word ("tháng 12", "năm 2027", "thứ 7", "quý 1") is a date;
    // "quý" (quarter) only with its accent, since stripped it is "quỹ" (fund).
    const before = clause.slice(0, matchIndex);
    if (
      !rawUnit &&
      (/(?:^|[^a-z0-9])(?:ngay|thang|tuan|nam|thu|mung|luc)\s*$/.test(toSearchText(before)) ||
        /(?:^|[^\p{L}\p{N}])quý\s*$/iu.test(before.normalize('NFC')))
    ) {
      continue;
    }
    // A bare count before a classifier ("2 ly cà phê 50k", "3 kg cam") is a quantity.
    if (
      !rawUnit &&
      /^(?:ly|coc|cai|chiec|hop|goi|kg|lit|qua|bat|to|suat|phan|lon|cuon|doi|tui|ve)(?![a-z0-9])/.test(
        afterText,
      )
    ) {
      continue;
    }
    const parsed = parseAmountMatch(rawNumber, rawUnit, Boolean(half));
    if (parsed.amount > 0) {
      results.push({
        amount: parsed.amount,
        warning: parsed.warning,
        index: match.index,
        length: full.length,
      });
    }
  }

  return results.sort((a, b) => a.index - b.index);
}

/** Every amount in the text, whole VND (the user's own figures an answer may repeat). */
export function extractVnAmounts(text: string): number[] {
  return extractAllAmounts(text).map((entry) => entry.amount);
}

function detectIncomeCategory(searchText: string): string | null {
  for (const group of INCOME_KEYWORDS) {
    if (includesAnyPhrase(searchText, group.keywords)) return group.categoryName;
  }
  return null;
}

function detectExpenseCategory(searchText: string): { categoryName: string; matched: boolean } {
  for (const group of EXPENSE_KEYWORDS) {
    if (includesAnyPhrase(searchText, group.keywords))
      return { categoryName: group.categoryName, matched: true };
  }
  return { categoryName: 'Other', matched: false };
}

function buildDescription(clause: string, amount: ExtractedAmount): string {
  const withoutAmount = `${clause.slice(0, amount.index)} ${clause.slice(amount.index + amount.length)}`;
  const cleaned = withoutAmount
    .replace(DATE_PATTERN, ' ')
    .replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    // "tôi ăn trưa", "mua rau hết": the speaker and the "it cost" verb are not the item.
    .replace(/^(?:tôi|mình|em|anh|chị|minh)\s+/iu, '')
    .replace(/\s+(?:hết|tốn|mất|het|ton|mat)$/iu, '')
    .trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toLocaleUpperCase('vi-VN') + cleaned.slice(1);
}

export interface ParseVnExpenseOptions {
  /** Injectable clock for deterministic tests. */
  now?: Date;
}

/**
 * Normalizes the amount/date found in free-form Vietnamese text. Used both
 * as ground truth fed to the LLM (so it never re-derives arithmetic or
 * relative dates) and as the first step of the full `rules` fallback below.
 */
export function extractAmountAndDate(
  text: string,
  options: ParseVnExpenseOptions = {},
): { amount: number; transactionDate: string; warning?: string } | null {
  const now = options.now ?? new Date();
  const allAmounts = extractAllAmounts(text);
  // Exactly one candidate, or none — an ambiguous multi-amount message has
  // nothing safe to hand the LLM as a "reuse this value" ground truth.
  if (allAmounts.length !== 1) return null;
  const [extracted] = allAmounts;
  if (!extracted) return null;
  const searchText = toSearchText(text);
  return {
    amount: extracted.amount,
    transactionDate: resolveTransactionDate(searchText, now),
    warning: extracted.warning,
  };
}

/** Full deterministic parse — the zero-cost `rules` provider in the LLM gateway fallback chain. */
export function parseVnExpense(
  text: string,
  options: ParseVnExpenseOptions = {},
): VnExpenseParseResult {
  const trimmed = text.trim();
  const now = options.now ?? new Date();

  if (!trimmed) {
    return {
      isTransaction: false,
      warnings: [],
      replyVi:
        'Chào bạn, mình là Milo! Bạn cứ nhắn một khoản thu/chi bằng câu tự nhiên là mình hiểu, ví dụ "cà phê 30 nghìn" hoặc "hôm qua ăn phở hết 45k" nhé.',
      miloMood: 'welcome',
    };
  }

  const allAmounts = extractAllAmounts(trimmed);
  if (allAmounts.length === 0) {
    if (includesAnyPhrase(toSearchText(trimmed), GREETING_KEYWORDS)) {
      return {
        isTransaction: false,
        warnings: [],
        replyVi:
          'Chào bạn! Mình là Milo đây. Bạn cứ nhắn khoản thu/chi tự nhiên là mình ghi được ngay, ví dụ "cà phê 30 nghìn", "hôm qua đổ xăng 50k" hoặc "nhận lương 15 triệu" nhé!',
        miloMood: 'welcome',
      };
    }
    return {
      isTransaction: false,
      warnings: [],
      replyVi:
        'Mình chưa thấy số tiền nào trong câu này nên chưa ghi được đâu. Bạn cứ nhắn tự nhiên là mình hiểu, ví dụ "cà phê 30 nghìn", "hôm qua đổ xăng 50k" hoặc "nhận lương 15 triệu" — cả khoản chi lẫn khoản thu Milo đều ghi được nhé!',
      miloMood: 'thinking',
    };
  }
  if (allAmounts.length > 1) {
    const formatted = allAmounts
      .map((a) => `${new Intl.NumberFormat('vi-VN').format(a.amount)}đ`)
      .join(', ');
    return {
      isTransaction: false,
      warnings: ['Có nhiều số tiền trong câu này.'],
      replyVi: `Mình thấy có ${allAmounts.length} số tiền trong câu này (${formatted}) nên chưa chắc tách thành những khoản nào. Nếu là nhiều khoản, bạn ghi mỗi khoản kèm số tiền và ngăn bằng dấu phẩy nhé, ví dụ "ăn trưa 30k, cà phê 25k".`,
      miloMood: 'thinking',
    };
  }
  const [extracted] = allAmounts;
  if (!extracted) {
    return {
      isTransaction: false,
      warnings: [],
      replyVi:
        'Mình chưa thấy số tiền nào trong câu này nên chưa ghi được đâu. Bạn cứ nhắn tự nhiên là mình hiểu, ví dụ "cà phê 30 nghìn" nhé!',
      miloMood: 'thinking',
    };
  }

  const searchText = toSearchText(trimmed);
  // Date phrases are stripped before keyword matching: "hôm qua" otherwise
  // leaves a bare "qua" that collides with the Shopping keyword "quà" (gift).
  const categorySearchText = toSearchText(trimmed.replace(DATE_PATTERN, ' '));
  const incomeCategoryName = detectIncomeCategory(categorySearchText);
  const type: 'INCOME' | 'EXPENSE' = incomeCategoryName ? 'INCOME' : 'EXPENSE';

  let categoryName: string;
  let categoryMatched: boolean;
  if (incomeCategoryName) {
    categoryName = incomeCategoryName;
    categoryMatched = true;
  } else {
    const detected = detectExpenseCategory(categorySearchText);
    categoryName = detected.categoryName;
    categoryMatched = detected.matched;
  }

  const description =
    buildDescription(trimmed, extracted) || (type === 'INCOME' ? 'Khoản thu' : 'Khoản chi');
  const warnings: string[] = [];
  if (extracted.warning) warnings.push(extracted.warning);
  if (!categoryMatched)
    warnings.push('Chưa nhận diện được danh mục — bạn kiểm tra lại giúp mình nhé.');

  const confidence = Math.max(
    0.35,
    Math.min(0.95, (categoryMatched ? 0.9 : 0.55) - (extracted.warning ? 0.15 : 0)),
  );

  const amountVi = new Intl.NumberFormat('vi-VN').format(extracted.amount);
  const transactionDate = resolveTransactionDate(searchText, now);

  return {
    isTransaction: true,
    type,
    amount: extracted.amount,
    transactionDate,
    description,
    categoryName,
    confidence: Number(confidence.toFixed(2)),
    warnings,
    replyVi: `Mình đã soạn đề xuất ${type === 'EXPENSE' ? 'khoản chi' : 'khoản thu'} ${amountVi}đ cho "${description}". Bạn kiểm tra rồi bấm Lưu nhé!`,
    miloMood: type === 'EXPENSE' ? 'saving' : 'happy',
  };
}

/** Items per message; a longer list is more likely pasted text than one chat message. */
export const MAX_EXPENSE_ITEMS = 10;

const DAY_PHRASES = [
  'hom nay',
  'hom qua',
  'hom kia',
  'toi qua',
  'ngay mai',
  'sang mai',
  'chieu mai',
];

/**
 * Splits on `separator` (one capturing group) so every clause holds one priced piece;
 * amount-less text ("hôm nay tôi", "ở Highlands") stays with its neighbour.
 */
function splitPricedClauses(text: string, separator: RegExp): string[] {
  const parts = text.split(separator);
  const clauses: string[] = [];
  let current = '';
  for (let index = 0; index < parts.length; index += 2) {
    const piece = parts[index] ?? '';
    if (extractAllAmounts(current).length > 0 && extractAllAmounts(piece).length > 0) {
      clauses.push(current);
      current = piece;
    } else {
      current += (index > 0 ? (parts[index - 1] ?? '') : '') + piece;
    }
  }
  clauses.push(current);
  return clauses.map((clause) => clause.trim()).filter(Boolean);
}

/**
 * "hôm nay ăn trưa 30k, uống nước 35k, mua rau hết 23k" → one parse per item.
 * `null` unless there are 2..MAX_EXPENSE_ITEMS amounts and each ends up alone in
 * its own clause (commas/semicolons/new lines, then "và", "với", "+"...): an
 * ambiguous message is never guessed. A day said once ("hôm nay") covers every item
 * that does not name its own.
 */
export function parseVnExpenseItems(
  text: string,
  options: ParseVnExpenseOptions = {},
): VnExpenseParseResult[] | null {
  const trimmed = text.trim();
  const amountCount = extractAllAmounts(trimmed).length;
  if (amountCount < 2 || amountCount > MAX_EXPENSE_ITEMS) return null;
  const clauses = splitPricedClauses(trimmed, /([,;\n]+)/u).flatMap((clause) =>
    extractAllAmounts(clause).length > 1
      ? splitPricedClauses(clause, /(\s+(?:và|va|với|voi|còn|con|rồi|roi|cộng|cong|\+)\s+)/iu)
      : [clause],
  );
  if (clauses.some((clause) => extractAllAmounts(clause).length !== 1)) return null;
  // "…, tổng cộng 88k" restates the items; recording it would double count.
  if (clauses.some((clause) => includesAnyPhrase(toSearchText(clause), ['tong', 'tat ca']))) {
    return null;
  }

  const now = options.now ?? new Date();
  const messageDate = resolveTransactionDate(toSearchText(trimmed), now);
  const items = clauses.map((clause) => {
    const parsed = parseVnExpense(clause, { now });
    return includesAnyPhrase(toSearchText(clause), DAY_PHRASES)
      ? parsed
      : { ...parsed, transactionDate: messageDate };
  });
  return items.every((item) => item.isTransaction) ? items : null;
}
