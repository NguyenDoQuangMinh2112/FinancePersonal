import { normalizeVnText } from './vn-date-range';

/**
 * Short names Vietnamese users give their banks and wallets, matched without diacritics.
 * Pure: no Nest/Prisma imports.
 */

/** Each group is one bank, wallet or cash; its first entry is the full name. */
const ALIAS_GROUPS: ReadonlyArray<readonly string[]> = [
  ['vietcombank', 'vcb'],
  ['techcombank', 'tcb'],
  ['mbbank', 'mb bank', 'mbb', 'mb'],
  ['bidv'],
  ['acb'],
  ['vpbank', 'vp bank', 'vpb'],
  ['tpbank', 'tp bank', 'tpb'],
  ['vib'],
  ['shb'],
  ['ocb'],
  ['msb'],
  ['agribank'],
  ['sacombank'],
  ['vietinbank', 'ctg'],
  ['momo'],
  ['zalopay', 'zalo pay'],
  ['shopeepay', 'shopee pay'],
  ['vnpay', 'vn pay'],
  ['tien mat', 'cash'],
];
const CASH_NAME = 'tien mat';

const GENERIC_PREFIX = /^(?:vi|the|tk|tai khoan|ngan hang)(?:\s+|$)/;

const spaced = (text: string) => ` ${text.replace(/[^a-z0-9]+/g, ' ')} `;
const hasWord = (text: string, word: string) => spaced(text).includes(` ${word} `);

/** "ví MoMo" -> "momo": no diacritics, no generic word before it. A bare "ví" names nothing: "". */
export function accountCore(name: string): string {
  return normalizeVnText(name).replace(GENERIC_PREFIX, '');
}

/** "zalo" fits "Ví ZaloPay": the words of `core` start words of the account's name. */
export function fitsAccountName(accountName: string, core: string): boolean {
  const name = normalizeVnText(accountName);
  return core.length < 3 ? hasWord(name, core) : spaced(name).includes(` ${core}`);
}

/** The full name of the bank, wallet or cash a text mentions ("thẻ VCB" -> "vietcombank"). */
export function knownAccountName(text: string): string | null {
  const normalized = normalizeVnText(text);
  return ALIAS_GROUPS.find((names) => names.some((name) => hasWord(normalized, name)))?.[0] ?? null;
}

export function isCashName(text: string): boolean {
  return knownAccountName(text) === CASH_NAME;
}

const ALIASES = ALIAS_GROUPS.flat()
  .sort((a, b) => b.length - a.length)
  .join('|');
const PAID_WITH = '(?:bang|qua|tu|tru|vao|quet|tra)';
const WALLET = '(?:vi|the|tk|tai khoan|ngan hang|app)';
const KNOWN_MENTION = [
  // "bằng VCB", "thẻ Techcombank", "trả qua ví MoMo"
  new RegExp(`(?<![a-z0-9])(?:${PAID_WITH} |${WALLET} )+(?<name>${ALIASES})(?![a-z0-9])`),
  // "cà phê 30k momo", "phở 45k (VCB)"
  new RegExp(`(?<![a-z0-9])(?<name>${ALIASES})[).!, ]*$`),
];
/** "bằng ví chung", "từ tài khoản lương": a wallet named by its own words. */
const OTHER_MENTION = new RegExp(
  `(?<![a-z0-9])${PAID_WITH} (?:vao )?(?:vi|the|tk|tai khoan) (?<name>[a-z][a-z0-9]*(?: [a-z][a-z0-9]*){0,2})`,
);
const NOT_A_NAME =
  /(?:^| )(?:hom|sang|trua|chieu|toi|ngay|luc|het|roi|nhe|nha|cua|minh|va|de|cho|khi|nay|kia|do).*$/;

/**
 * The wallet a message says was used, as the user typed it, or null. A top-up ("nạp ví momo 100k")
 * names where the money goes, not where it comes from.
 */
export function accountMention(message: string): string | null {
  const text = message.normalize('NFC').replace(/\s+/g, ' ').trim();
  const normalized = normalizeVnText(text);
  if (hasWord(normalized, 'nap')) return null;
  // Diacritics fold one to one, so an index in `normalized` is an index in `text`.
  const original = (match: RegExpExecArray, name: string) => {
    const at = match.index + match[0].lastIndexOf(name);
    return text.slice(at, at + name.length);
  };
  for (const pattern of KNOWN_MENTION) {
    const match = pattern.exec(normalized);
    if (match?.groups?.name) return original(match, match.groups.name);
  }
  const match = OTHER_MENTION.exec(normalized);
  const name = match?.groups?.name?.replace(NOT_A_NAME, '').trim();
  return match && name ? original(match, name) : null;
}
