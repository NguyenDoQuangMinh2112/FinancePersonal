import type { EventCategory } from '@finmate/contracts';
import { isValidDateOnly } from '@finmate/contracts';

/**
 * Deterministic Vietnamese event-request parser for the L2 `propose_event`
 * tool. Pure (no Nest/Prisma imports) so it is unit-testable in isolation.
 *
 * Handles the date forms people actually type:
 *  - "ngày 18 tháng 6 2027" / "ngay 18 thang 6 nam 2027"
 *  - "18/6/2027" / "18-6-2027"
 *  - "14/2" (no year → the next future occurrence)
 *  - "ngày 18 tháng 6" (no year → the next future occurrence)
 *
 * A date is never guessed: when no date can be resolved the result is `null`
 * and the caller does not propose anything.
 */

export interface VnEventRequest {
  /** Event title with the date phrase and command words stripped. */
  title: string;
  /** Local calendar day `YYYY-MM-DD`. */
  date: string;
  category: EventCategory;
  /** Planned budget as canonical money string; "0.00" when none was stated. */
  estimatedCost: string;
  /** Milo mood that fits this kind of event. */
  mood: 'love' | 'travel' | 'reminder';
}

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

function formatDate(year: number, month: number, day: number): string {
  return `${year.toString().padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/** Lowercase + strip diacritics, one character at a time so indexes stay aligned. */
function fold(text: string): string {
  let out = '';
  for (const ch of text) {
    const base = ch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd');
    const lower = base.toLowerCase();
    out += lower.length === ch.length ? lower : ch;
  }
  return out;
}

interface DateMatch {
  date: string;
  start: number;
  end: number;
}

/** Next occurrence of `month/day` on or after `today`, or the given year. */
function resolveDayMonth(
  day: number,
  month: number,
  year: number | null,
  today: string,
): string | null {
  const todayYear = Number(today.slice(0, 4));
  const candidate = (y: number) => {
    const value = formatDate(y, month, day);
    return isValidDateOnly(value) ? value : null;
  };
  if (year !== null) return candidate(year);
  const thisYear = candidate(todayYear);
  if (thisYear && thisYear >= today) return thisYear;
  return candidate(todayYear + 1);
}

function findDate(folded: string, today: string): DateMatch | null {
  // "ngày 18 tháng 6 [năm] 2027"
  const words =
    /(?<![a-z0-9])ngay\s+(\d{1,2})\s+thang\s+(\d{1,2})(?:\s*,?\s*(?:nam\s+)?(\d{4}))?(?![a-z0-9])/.exec(
      folded,
    );
  if (words) {
    const date = resolveDayMonth(
      Number(words[1]),
      Number(words[2]),
      words[3] ? Number(words[3]) : null,
      today,
    );
    if (date) return { date, start: words.index, end: words.index + words[0].length };
  }
  // "18/6/2027", "18-6-2027", "14/2"
  const numeric =
    /(?<![\d/-])(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?![\d/-])(?!\s*(?:h|gio|tieng|phut|ngay|dem)(?![a-z]))/.exec(
      folded,
    );
  if (numeric) {
    let year: number | null = numeric[3] ? Number(numeric[3]) : null;
    if (year !== null && numeric[3]!.length === 2) year += 2000;
    const date = resolveDayMonth(Number(numeric[1]), Number(numeric[2]), year, today);
    if (date) return { date, start: numeric.index, end: numeric.index + numeric[0].length };
  }
  return null;
}

const CATEGORY_RULES: Array<[EventCategory, RegExp]> = [
  ['BIRTHDAY', /(?<![a-z0-9])(sinh nhat|thoi noi|birthday)(?![a-z0-9])/],
  ['ANNIVERSARY', /(?<![a-z0-9])(ky niem|anniversary|ngay yeu)(?![a-z0-9])/],
  ['TRAVEL', /(?<![a-z0-9])(du lich|chuyen di|nghi duong|phuot|trip)(?![a-z0-9])/],
  ['DEADLINE', /(?<![a-z0-9])(han chot|han nop|deadline|dong tien|nop thue)(?![a-z0-9])/],
  ['APPOINTMENT', /(?<![a-z0-9])(kham|hen|gap|hop|phong van|cat toc|appointment)(?![a-z0-9])/],
];

const LEADING_COMMAND =
  /^(?:(?:xin|hay|vui long|giup (?:toi|minh)|cho (?:toi|minh)|nhac nho|nhac|them|tao|dat lich|len lich|ghi nho|luu|su kien|toi|minh)(?![a-z0-9])\s*)+/;

const TRAILING_FILLER =
  /(?:[\s,.:;-]*(?<![a-z0-9])(?:vao lich|vao ngay|vao|nhe|di|giup toi|giup minh)(?![a-z0-9]))+[\s,.:;!?-]*$/;

function cleanTitle(original: string, folded: string, match: DateMatch): string {
  // Blank out the date phrase in both copies (same length, so indexes align).
  const blank = (value: string) =>
    value.slice(0, match.start) + ' '.repeat(match.end - match.start) + value.slice(match.end);
  let title = blank(original).replace(/\s+/g, ' ').trim();
  let titleFolded = blank(folded).replace(/\s+/g, ' ').trim();
  // Strip leading command words on the folded copy, apply the same cut to the original.
  const lead = LEADING_COMMAND.exec(titleFolded);
  if (lead) {
    title = title.slice(lead[0].length).trimStart();
    titleFolded = titleFolded.slice(lead[0].length).trimStart();
  }
  const trail = TRAILING_FILLER.exec(titleFolded);
  if (trail) {
    title = title.slice(0, trail.index).trimEnd();
    titleFolded = titleFolded.slice(0, trail.index).trimEnd();
  }
  title = title.replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, '').trim();
  return title ? title.charAt(0).toLocaleUpperCase('vi-VN') + title.slice(1) : '';
}

/**
 * Parses a Vietnamese event declaration into a concrete event request, or
 * `null` when no calendar date can be resolved (never guesses).
 */
export function parseVnEventRequest(message: string, today: string): VnEventRequest | null {
  const original = message.normalize('NFC').trim();
  if (!original) return null;
  const folded = fold(original);
  const match = findDate(folded, today);
  if (!match) return null;
  const title = cleanTitle(original, folded, match);
  if (!title) return null;
  const foldedTitle = fold(title);
  const category = CATEGORY_RULES.find(([, pattern]) => pattern.test(foldedTitle))?.[0] ?? 'OTHER';
  const mood: VnEventRequest['mood'] =
    category === 'BIRTHDAY' || category === 'ANNIVERSARY'
      ? 'love'
      : category === 'TRAVEL'
        ? 'travel'
        : 'reminder';
  return { title, date: match.date, category, estimatedCost: '0.00', mood };
}

/** True when the message names a concrete calendar date (used for intent routing). */
export function hasVnEventDate(message: string, today: string): boolean {
  return findDate(fold(message.normalize('NFC').trim()), today) !== null;
}
