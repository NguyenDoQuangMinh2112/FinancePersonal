/** Titles of saved Milo conversations. Pure: no Nest/Prisma imports. */

const MAX_TITLE_LENGTH = 60;
/** Longer than this, the model answered the user instead of naming the conversation. */
const MAX_RAW_TITLE_LENGTH = 100;
const PRIVATE_MARK = '[đã ẩn]';
/** What the model returns when the messages have no topic yet (only a greeting). */
export const NO_TOPIC = 'CHUA_RO';

const EMAIL = /\S+@\S+\.\S+/g;
const AMOUNT_WITH_UNIT =
  /\d+(?:[.,]\d+)*\s*(?:trăm|nghìn|nghin|ngàn|ngan|triệu|trieu|tỷ|tỉ|ty|ti|vnđ|vnd|đồng|dong|củ|cu|cành|chai|lít|usd|tr|k|m|đ|d|₫|\$)(?!\p{L})\d*/giu;
/** Grouped or long digit runs: plain amounts, phone, card and account numbers. Years stay. */
const LONG_NUMBER = /\d{1,4}(?:[., \u00A0]\d{3})+|\d{5,}/g;

/** Removes amounts and identifiers: a title needs the topic only, and the provider keeps the text. */
export function hidePrivateDetails(text: string): string {
  return text
    .replace(EMAIL, PRIVATE_MARK)
    .replace(AMOUNT_WITH_UNIT, PRIVATE_MARK)
    .replace(LONG_NUMBER, PRIVATE_MARK);
}

function toTitle(text: string): string | null {
  const line = text.replace(/\s+/g, ' ').trim();
  if (!line) return null;
  const chars = [...line];
  const title =
    chars.length > MAX_TITLE_LENGTH
      ? `${chars
          .slice(0, MAX_TITLE_LENGTH - 1)
          .join('')
          .replace(/\s+\S*$/, '')}…`
      : line;
  return title.charAt(0).toLocaleUpperCase('vi') + title.slice(1);
}

/** The model's reply as a one-line title, or null when it gave none. */
export function parseModelTitle(raw: string): string | null {
  const line = raw
    .split('\n')
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  if (!line || line.includes(NO_TOPIC) || line.length > MAX_RAW_TITLE_LENGTH) return null;
  return toTitle(
    line
      .replaceAll(PRIVATE_MARK, ' ')
      .replace(/[\p{Extended_Pictographic}\uFE0F"“”`*#]/gu, '')
      .trim()
      .replace(/^tiêu đề\s*:/iu, '')
      .replace(/[.:;,]+$/, ''),
  );
}

/** Shown until a model has named the conversation: the user's own first message. */
export function titleFromFirstMessage(message: string | undefined): string | null {
  return message ? toTitle(message) : null;
}
