import {
  MEMORY_KEY_MAX_CHARS,
  MEMORY_VALUE_MAX_CHARS,
  type SaveMemoryInput,
} from '@finmate/contracts';
import { parseDefaultAccountRule } from './default-account-rule';
import { normalizeVnText } from './vn-date-range';

/**
 * "Nhớ giúp mình …", "ghi nhớ là …", "từ giờ mặc định …": the user asks Milo to remember
 * something. It only ever becomes a proposal they approve. Matched on accented text, each vowel
 * also accepting its bare form ("nho giup minh"): stripped, "nhớ" equals "nhỏ" and "nho".
 */
const REMEMBER =
  /^(?:(?:milo|b[ạa]n)(?: [ơo]i)?[ ,!]*)?(?:h[ãa]y |nh[ờo] )?(?:ghi nh[ớo](?! kho[ảa]n)(?: (?:gi[úu]p|gi[ùu]m|h[ộo]))?|nh[ớo] (?:gi[úu]p|gi[ùu]m|h[ộo]|r[ằa]ng|l[àa]|cho)(?! nh[ắa]c))(?: (?:m[ìi]nh|t[ôo]i|em|m[ìi]nh nh[ée]))?(?: (?:r[ằa]ng|l[àa]))?(?![\p{L}\p{N}])[ :,-]*(?<value>.+)$/u;
const FROM_NOW_ON =
  /(?:^|[^\p{L}\p{N}])t[ừu] (?:gi[ờo]|nay|b[âa]y gi[ờo]|h[ôo]m nay)(?: tr[ởo] [đd]i)?[ ,]+(?:.* )?(?:m[ặa]c [đd][ịi]nh|lu[ôo]n|c[ứu]|h[ãa]y|[đd][ừu]ng)(?![\p{L}\p{N}])/u;

function categoryOf(text: string): SaveMemoryInput['category'] {
  const normalized = normalizeVnText(text);
  const has = (words: string) =>
    new RegExp(`(?:^|[^a-z0-9])(?:${words})(?![a-z0-9])`).test(normalized);
  if (has('mac dinh|luon|tu gio|tu nay|dung|khong bao gio')) return 'RULE';
  if (has('muc tieu|tiet kiem|de danh|quy')) return 'GOAL_CONTEXT';
  if (has('thuong|thoi quen|moi (?:sang|toi|ngay|tuan|thang)')) return 'HABIT';
  return 'PREFERENCE';
}

/** What to remember, or null when the message is not such a request (questions never are). */
export function parseVnMemoryRequest(message: string): SaveMemoryInput | null {
  const text = message.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (text.endsWith('?')) return null;
  const lower = text.toLowerCase();
  const remembered = REMEMBER.exec(lower)?.groups?.value;
  if (!remembered && !FROM_NOW_ON.test(lower)) return null;
  // Same length as `lower`, so slicing from the end keeps the user's own capitals.
  const value = (remembered ? text.slice(text.length - remembered.length) : text)
    .slice(0, MEMORY_VALUE_MAX_CHARS)
    .trim();
  const key = value.split(' ').slice(0, 8).join(' ').slice(0, MEMORY_KEY_MAX_CHARS).trim();
  return {
    key,
    value,
    category: parseDefaultAccountRule({ key, value }) ? 'RULE' : categoryOf(value),
  };
}
