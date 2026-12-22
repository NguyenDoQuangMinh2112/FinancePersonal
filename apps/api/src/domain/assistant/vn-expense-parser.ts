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

const AMOUNT_PATTERN =
  /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(nghìn|ngàn|triệu|tỷ|tỉ|vnd|đồng|củ|cành|chai|tr|k|đ|d)?(\s*rưỡi)?(?![\p{L}\p{N}])/giu;

/** Chat shorthand with the unit letter wedged between two digit groups: "1m5" = 1.5 triệu, "1k5" = 1500. */
const SHORTHAND_AMOUNT_PATTERN = /(\d+)(m|k)(\d)(?![\p{L}\p{N}])/giu;

const DATE_PATTERN =
  /(?<![\p{L}])(sáng hôm nay|sáng nay|trưa nay|chiều nay|tối nay|hôm nay|sáng mai|chiều mai|ngày mai|tối qua|hôm qua|hôm kia|sang hom nay|sang nay|trua nay|chieu nay|toi nay|hom nay|sang mai|chieu mai|ngay mai|toi qua|hom qua|hom kia|sáng|trưa|chiều|tối|sang|trua|chieu|toi)(?![\p{L}])/giu;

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

function toSearchText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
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
  if (unit === 'k' || unit === 'nghin' || unit === 'ngan' || unit === 'canh') return 'k';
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
  if (unit === 'k') scaled = numericValue * 1_000;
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

/** Every distinct amount found in the text, in reading order — used to detect ambiguous multi-amount messages. */
function extractAllAmounts(clause: string): ExtractedAmount[] {
  const results: ExtractedAmount[] = [];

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
      replyVi: `Mình thấy có ${allAmounts.length} số tiền trong câu này (${formatted}) nên chưa biết ghi khoản nào. Bạn nhắn lại với đúng 1 khoản thu/chi thôi nhé, ví dụ "cà phê 30 nghìn".`,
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
    replyVi: `Mình đã ghi nhận ${type === 'EXPENSE' ? 'khoản chi' : 'khoản thu'} ${amountVi}đ cho "${description}". Bạn kiểm tra rồi bấm Lưu nhé!`,
    miloMood: type === 'EXPENSE' ? 'saving' : 'happy',
  };
}
