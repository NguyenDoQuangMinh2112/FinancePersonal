import type { DefaultAccountRule } from '@finmate/contracts';
import { normalizeVnText } from './vn-date-range';

/**
 * Reads a saved memory as "this kind of spending is paid from that account": "ăn uống mặc định
 * trừ MoMo", or a memory named "Ví ăn uống" that says "MoMo". The rule is derived from the text
 * each time, so memories saved before this existed work too. Pure: no Nest/Prisma imports.
 */

/** Words around the category and the account that name neither. */
const LEAD =
  /^(?:(?:tu (?:gio|nay|bay gio|hom nay)(?: tro di)?|mac dinh|luon(?: luon)?|hay|cu|nho|la|cac|moi|nhung|khoan|chi tieu|cho|toi|minh|em)[ ,:]+)+/;
const CATEGORY_TAIL = /(?:\s+(?:thi|la|luon|mac dinh|se|deu|toi|minh|em|cu|nen|phai|hay))+$/;
const ACCOUNT_TAIL = /(?:\s+(?:nhe|nha|di|luon|giup minh|cho minh|mac dinh|het))+$/;

const PATTERNS = [
  // "trừ tiền ăn trưa vào MoMo"
  /^(?:tru|tra|thanh toan|chi|ghi|tinh|lay) (?<category>.+?) (?:vao|bang|qua|tu) (?<account>.+)$/,
  // "dùng MoMo cho ăn uống"
  /^(?:dung|xai|lay) (?<account>.+?) (?:cho|khi|de) (?<category>.+)$/,
  // "ăn uống trừ vào MoMo", "ăn uống mặc định dùng ví MoMo"
  /^(?<category>.+?) (?:tru|tra|thanh toan|dung|quet|xai)(?: tien)?(?: luon)?(?: (?:vao|bang|qua|tu|o|trong))? (?<account>.+)$/,
];
/** A memory's name: "Ví ăn uống", "Tài khoản mặc định cho đi lại". */
const NAMED_KEY =
  /^(?:vi|the|tk|tai khoan)(?: mac dinh)?(?: (?:cho|khi|cua))? (?<category>.+?)(?: mac dinh)?$/;

const MAX_CATEGORY_WORDS = 6;
const MAX_ACCOUNT_WORDS = 5;

/** What people call the seeded categories (`DEFAULT_CATEGORY_SEEDS`, English names). */
const CATEGORY_NAMES: ReadonlyArray<readonly string[]> = [
  ['food', 'an uong', 'do an', 'thuc an', 'tien an'],
  ['transportation', 'di lai', 'di chuyen', 'xe co', 'giao thong'],
  ['shopping', 'mua sam'],
  ['entertainment', 'giai tri', 'vui choi'],
  ['travel', 'du lich'],
  ['gifts', 'qua tang', 'qua cap'],
  ['family', 'gia dinh'],
  ['personal', 'ca nhan'],
  ['utilities', 'hoa don', 'tien ich', 'dien nuoc'],
  ['healthcare', 'suc khoe', 'y te'],
];

function ruleFrom(category = '', account = ''): DefaultAccountRule | null {
  const categoryKeyword = category.replace(LEAD, '').replace(CATEGORY_TAIL, '').trim();
  const accountKeyword = account.replace(ACCOUNT_TAIL, '').trim();
  if (!categoryKeyword || !accountKeyword || /\d{3}/.test(accountKeyword)) return null;
  return categoryKeyword.split(' ').length <= MAX_CATEGORY_WORDS &&
    accountKeyword.split(' ').length <= MAX_ACCOUNT_WORDS
    ? { type: 'DEFAULT_ACCOUNT_FOR_CATEGORY', categoryKeyword, accountKeyword }
    : null;
}

/** The rule a memory states, or null; keywords come back without diacritics. */
export function parseDefaultAccountRule(memory: {
  key: string;
  value: string;
}): DefaultAccountRule | null {
  // "đừng" (don't) and "dùng" (use) are the same word once stripped.
  if (/(?<!\p{L})(?:đừng|không|chớ|ko)(?!\p{L})/iu.test(memory.value.normalize('NFC'))) return null;
  const value = normalizeVnText(memory.value).replace(/[.!,;]+$/, '');
  const text = value.replace(LEAD, '');
  for (const pattern of PATTERNS) {
    const groups = pattern.exec(text)?.groups;
    const rule = groups && ruleFrom(groups.category, groups.account);
    if (rule) return rule;
  }
  const named = NAMED_KEY.exec(normalizeVnText(memory.key))?.groups?.category;
  // The value alone must be the account: "MoMo", "ví MoMo".
  return named && value.split(' ').length <= 3 ? ruleFrom(named, value) : null;
}

/** Whether a rule covers a transaction, given its category names and description. */
export function ruleCovers(rule: DefaultAccountRule, texts: readonly string[]): boolean {
  const names = CATEGORY_NAMES.find((group) => group.includes(rule.categoryKeyword)) ?? [];
  return texts.some((text) => {
    const normalized = normalizeVnText(text);
    return names.includes(normalized) || ` ${normalized} `.includes(` ${rule.categoryKeyword} `);
  });
}
