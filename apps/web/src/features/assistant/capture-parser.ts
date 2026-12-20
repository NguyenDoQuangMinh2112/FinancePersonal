import type { DraftItem, DraftType } from './types';

export const MAX_CAPTURE_LENGTH = 2000;
export const MAX_DRAFTS_PER_CAPTURE = 20;

export interface ParseCaptureOptions {
  /** Injectable clock for deterministic tests. */
  now?: Date;
}

export interface ParseCaptureResult {
  drafts: DraftItem[];
  clarifyingMessage?: string;
  warnings: string[];
}

const AMOUNT_PATTERN =
  /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(nghìn|ngàn|triệu|tỷ|tỉ|vnd|đồng|tr|k|đ|d)?(?![\p{L}\p{N}])/giu;

const DATE_PATTERN =
  /(?<![\p{L}])(sáng hôm nay|sáng nay|trưa nay|chiều nay|tối nay|hôm nay|sáng mai|chiều mai|ngày mai|tối qua|hôm qua|hôm kia|sang hom nay|sang nay|trua nay|chieu nay|toi nay|hom nay|sang mai|chieu mai|ngay mai|toi qua|hom qua|hom kia|sáng|trưa|chiều|tối|sang|trua|chieu|toi)(?![\p{L}])/giu;

const EXPENSE_KEYWORDS: ReadonlyArray<{ categoryId: string; keywords: ReadonlyArray<string> }> = [
  {
    categoryId: 'housing',
    keywords: [
      'tien tro',
      'tien nha',
      'thue nha',
      'tien phong',
      'thue phong',
      'nha tro',
      'o tro',
      'rent',
    ],
  },
  {
    categoryId: 'bills',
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
    categoryId: 'transport',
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
    categoryId: 'fun',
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
    categoryId: 'health',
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
    ],
  },
  {
    categoryId: 'education',
    keywords: [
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
    categoryId: 'shopping',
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
  {
    categoryId: 'food',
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

const INCOME_KEYWORDS: ReadonlyArray<{ categoryId: string; keywords: ReadonlyArray<string> }> = [
  { categoryId: 'salary', keywords: ['nhan luong', 'tien luong', 'luong', 'salary', 'payroll'] },
  { categoryId: 'bonus', keywords: ['thuong', 'bonus', 'hoa hong'] },
  {
    categoryId: 'other-income',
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

/** Removes Vietnamese diacritics so both accented and unaccented input match. */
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

function makeId(prefix: string): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  const suffix =
    typeof cryptoApi?.randomUUID === 'function'
      ? cryptoApi.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${suffix}`;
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
  if (includesAnyPhrase(searchText, ['hom qua', 'hôm qua', 'toi qua', 'tối qua'])) {
    return shiftDate(base, -1);
  }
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
  if (unit === 'k' || unit === 'nghin' || unit === 'ngan') return 'k';
  if (unit === 'tr' || unit === 'trieu') return 'million';
  if (unit === 'ty' || unit === 'ti') return 'billion';
  if (unit === 'd' || unit === 'vnd' || unit === 'dong') return 'currency';
  return 'none';
}

function parseAmountMatch(
  rawNumber: string,
  rawUnit: string | undefined,
): { amount: number; warning?: string } {
  const unit = classifyUnit(rawUnit);
  const isGrouped = /^\d{1,3}(?:[.,]\d{3})+$/.test(rawNumber);
  const numericValue = isGrouped
    ? Number(rawNumber.replace(/[.,]/g, ''))
    : Number(rawNumber.replace(',', '.'));

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return { amount: 0 };
  }

  let scaled = numericValue;
  if (unit === 'k') scaled = numericValue * 1_000;
  else if (unit === 'million') scaled = numericValue * 1_000_000;
  else if (unit === 'billion') scaled = numericValue * 1_000_000_000;

  if (scaled < 1_000 && unit !== 'billion') {
    const needsClarification = unit === 'none' || unit === 'currency';
    if (needsClarification) {
      const fallback = scaled * 1_000;
      return {
        amount: Math.round(fallback),
        warning: `Số tiền “${rawNumber}” chưa rõ đơn vị nên tạm tính là ${new Intl.NumberFormat('vi-VN').format(fallback)}đ.`,
      };
    }
  }

  return { amount: Math.round(scaled) };
}

interface ExtractedAmount {
  amount: number;
  warning?: string;
  /** Start/length of the matched amount span in the original clause. */
  index: number;
  length: number;
}

function extractAmount(clause: string): ExtractedAmount | null {
  AMOUNT_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = AMOUNT_PATTERN.exec(clause)) !== null) {
    const [full, rawNumber, rawUnit] = match;
    if (!rawNumber) continue;
    const parsed = parseAmountMatch(rawNumber, rawUnit);
    if (parsed.amount > 0) {
      return {
        amount: parsed.amount,
        warning: parsed.warning,
        index: match.index,
        length: full.length,
      };
    }
  }
  return null;
}

function detectIncomeCategory(searchText: string): string | null {
  for (const group of INCOME_KEYWORDS) {
    if (includesAnyPhrase(searchText, group.keywords)) return group.categoryId;
  }
  return null;
}

function detectExpenseCategory(searchText: string): { categoryId: string; matched: boolean } {
  for (const group of EXPENSE_KEYWORDS) {
    if (includesAnyPhrase(searchText, group.keywords)) {
      return { categoryId: group.categoryId, matched: true };
    }
  }
  return { categoryId: 'other', matched: false };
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

function defaultAccountId(type: DraftType, categoryId: string, amount: number): string {
  if (type === 'INCOME' || categoryId === 'bills' || amount >= 500_000) return 'bank';
  return 'cash';
}

/**
 * Deterministic local rules parser for the FinMate Assistant preview
 * (docs/PRD.md §4.10 rules). Never touches balances or ledger storage — it only
 * proposes draft items that the user must review and confirm.
 */
export function parseCapture(input: string, options: ParseCaptureOptions = {}): ParseCaptureResult {
  const text = input.trim();
  if (!text) {
    return {
      drafts: [],
      clarifyingMessage: 'Bạn hãy nhập nội dung cần ghi, ví dụ: “cà phê 30 nghìn”.',
      warnings: [],
    };
  }
  if (text.length > MAX_CAPTURE_LENGTH) {
    return {
      drafts: [],
      clarifyingMessage: `Nội dung quá dài (tối đa ${MAX_CAPTURE_LENGTH.toLocaleString('vi-VN')} ký tự). Bạn hãy rút gọn lại nhé.`,
      warnings: [],
    };
  }

  const now = options.now ?? new Date();
  const clauses = text
    .split(/;|\n|(?<!\d),|,(?!\d)|\s+(?:và|rồi)\s+/iu)
    .map((clause) => clause.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const drafts: DraftItem[] = [];
  const warnings: string[] = [];

  for (const clause of clauses) {
    if (drafts.length >= MAX_DRAFTS_PER_CAPTURE) {
      warnings.push(`Chỉ ghi nhận tối đa ${MAX_DRAFTS_PER_CAPTURE} khoản mỗi lần.`);
      break;
    }

    const extracted = extractAmount(clause);
    if (!extracted) continue;

    const searchText = toSearchText(clause);
    const incomeCategoryId = detectIncomeCategory(searchText);
    const type: DraftType = incomeCategoryId ? 'INCOME' : 'EXPENSE';

    let categoryId: string;
    let categoryMatched: boolean;
    if (incomeCategoryId) {
      categoryId = incomeCategoryId;
      categoryMatched = true;
    } else {
      const detected = detectExpenseCategory(searchText);
      categoryId = detected.categoryId;
      categoryMatched = detected.matched;
    }

    const description =
      buildDescription(clause, extracted) || (type === 'INCOME' ? 'Khoản thu' : 'Khoản chi');

    const itemWarnings: string[] = [];
    if (extracted.warning) itemWarnings.push(extracted.warning);
    if (!categoryMatched) {
      itemWarnings.push('Chưa nhận diện được danh mục — bạn kiểm tra lại giúp mình.');
    }

    const confidence = Math.max(
      0.35,
      Math.min(0.95, (categoryMatched ? 0.9 : 0.55) - (extracted.warning ? 0.15 : 0)),
    );

    drafts.push({
      id: makeId('draft'),
      type,
      amount: extracted.amount,
      transactionDate: resolveTransactionDate(searchText, now),
      description,
      categoryId,
      accountId: defaultAccountId(type, categoryId, extracted.amount),
      confidence: Number(confidence.toFixed(2)),
      needsReview: itemWarnings.length > 0,
      warnings: itemWarnings,
    });
  }

  if (drafts.length === 0) {
    return {
      drafts: [],
      clarifyingMessage:
        'Mình chưa hiểu khoản chi nào. Bạn thử nhập: “cà phê 30 nghìn” hoặc “sáng nay ăn phở 45k”.',
      warnings,
    };
  }

  return { drafts, warnings };
}

export { makeId };
