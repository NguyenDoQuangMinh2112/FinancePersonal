import {
  EVENT_REMINDER_MINUTES,
  HOLIDAY_DEFAULT_REMINDER_MINUTES,
  type AgentEventDraftWarning,
  type EventCategory,
  type UpdateEventDraftInput,
} from '@finmate/contracts';
import { zonedToUtc } from '../../common/date';
import { parseDateParts } from '../../common/finance';
import {
  allDayBounds,
  catalogHolidayFor,
  isCatalogYear,
  matchCatalogAlias,
  type CatalogHoliday,
} from './holiday-catalog';
import { addSolarDays, formatSolarDate, parseSolarDate } from './lunar-calendar';

/**
 * Deterministic Vietnamese/English event-request parser for D20 drafts. It only
 * extracts local fields; holiday dates come from the catalog and anything
 * ambiguous stays `null` with a warning — a date is never guessed.
 */

export interface ParsedEventDraft {
  title: string;
  category: EventCategory;
  allDay: boolean;
  /** Local `YYYY-MM-DD`, or `null` when unresolved. */
  startDate: string | null;
  /** Local inclusive end date (all-day events). */
  endDate: string | null;
  /** Local wall-clock start for timed events; `null` for all-day. */
  startTime: { hour: number; minute: number } | null;
  reminderMinutesBefore: number | null;
  holiday: CatalogHoliday | null;
  description: string | null;
  warnings: AgentEventDraftWarning[];
}

const TITLE_MAX = 120;
/** Timed events without an end time default to this length (`DURATION_ASSUMED`). */
export const ASSUMED_TIMED_DURATION_MINUTES = 60;

/**
 * Lowercase + strip diacritics one character at a time so match indexes stay
 * valid in the original (NFC) text — titles are cut from the original.
 */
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

interface Span {
  start: number;
  end: number;
}

/** Finds `pattern` in folded text, skipping matches overlapping already-consumed spans. */
function take(folded: string, pattern: RegExp, consumed: Span[]): RegExpExecArray | null {
  const global = new RegExp(
    pattern.source,
    pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
  );
  for (let match = global.exec(folded); match; match = global.exec(folded)) {
    const span = { start: match.index, end: match.index + match[0].length };
    if (!consumed.some((other) => span.start < other.end && other.start < span.end)) {
      consumed.push(span);
      return match;
    }
    if (match[0].length === 0) global.lastIndex += 1;
  }
  return null;
}

const B = '(?<![a-z0-9])';
const E = '(?![a-z0-9])';

const REMINDER_UNIT_MINUTES: Record<string, number> = {
  tuan: 10080,
  ngay: 1440,
  gio: 60,
  tieng: 60,
  h: 60,
  phut: 1,
};

function parseReminder(
  folded: string,
  consumed: Span[],
): { minutes: number | null; warning: boolean } | null {
  const offset = take(
    folded,
    new RegExp(
      `${B}(?:(?:nhac|bao)(?: nho)?(?: toi| minh)? )?(?:truoc|som hon|som) (\\d{1,3}|mot) ?(tuan|ngay|gio|tieng|phut|h)${E}`,
    ),
    consumed,
  );
  if (offset) {
    const count = offset[1] === 'mot' ? 1 : Number(offset[1]);
    const minutes = count * (REMINDER_UNIT_MINUTES[offset[2] ?? ''] ?? 0);
    return (EVENT_REMINDER_MINUTES as readonly number[]).includes(minutes)
      ? { minutes, warning: false }
      : { minutes: HOLIDAY_DEFAULT_REMINDER_MINUTES, warning: true };
  }
  if (take(folded, new RegExp(`${B}(?:nhac )?(?:dung gio|khi bat dau)${E}`), consumed)) {
    return { minutes: 0, warning: false };
  }
  return null;
}

/** Next occurrence of `month/day` on or after `today` (local), or that exact year. */
function resolveDayMonth(
  day: number,
  month: number,
  year: number | null,
  today: string,
): string | null {
  const todayYear = Number(today.slice(0, 4));
  const build = (y: number) => {
    const candidate = formatSolarDate({ year: y, month, day });
    return parseSolarDate(candidate) ? candidate : null;
  };
  if (year !== null) return build(year);
  const thisYear = build(todayYear);
  if (thisYear && thisYear >= today) return thisYear;
  return build(todayYear + 1);
}

const WEEKDAYS: Record<string, number> = {
  'chu nhat': 0,
  hai: 1,
  '2': 1,
  ba: 2,
  '3': 2,
  tu: 3,
  '4': 3,
  nam: 4,
  '5': 4,
  sau: 5,
  '6': 5,
  bay: 6,
  '7': 6,
};

function parseDate(folded: string, today: string, consumed: Span[]): string | null {
  const iso = take(folded, /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/, consumed);
  if (iso) return resolveDayMonth(Number(iso[3]), Number(iso[2]), Number(iso[1]), today);
  const explicit =
    // "9-10h" / "2-3 ngày" are ranges, not day/month.
    take(
      folded,
      /(?<![\d/-])(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4})|,? nam (\d{4}))?(?![\d/-])(?! ?(?:h|gio|tieng|phut|ngay|dem)(?![a-z]))/,
      consumed,
    ) ??
    take(
      folded,
      new RegExp(`${B}ngay (\\d{1,2}) thang (\\d{1,2})(?:,? nam (\\d{4}))?${E}`),
      consumed,
    );
  if (explicit) {
    const day = Number(explicit[1]);
    const month = Number(explicit[2]);
    const year = explicit[3] ?? explicit[4];
    return resolveDayMonth(day, month, year ? Number(year) : null, today);
  }
  // Bare "mai"/"nay" only count after a time word ("9h mai", "tối nay"): "Mai" is also a name.
  const timeWord =
    '(?:sang|trua|chieu|toi|dem|\\d{1,2}h(?:\\d{2})?|\\d{1,2} gio(?: \\d{1,2})?|\\d{1,2}:\\d{2})';
  const relative: Array<[string, number]> = [
    ['hom nay|today', 0],
    [`(?<=${timeWord} )nay`, 0],
    ['ngay mai|tomorrow', 1],
    [`(?<=${timeWord} )mai`, 1],
    ['ngay kia|ngay mot', 2],
  ];
  for (const [phrase, days] of relative) {
    if (take(folded, new RegExp(`${B}(?:${phrase})${E}`), consumed))
      return addSolarDays(today, days);
  }
  const weekday = take(
    folded,
    new RegExp(
      `${B}(?:thu (hai|ba|tu|nam|sau|bay|[2-7])|(chu nhat))(?: (tuan (?:sau|toi|nay)))?${E}`,
    ),
    consumed,
  );
  if (weekday) {
    const target = WEEKDAYS[weekday[1] ?? weekday[2] ?? ''] ?? 0;
    const parts = parseSolarDate(today);
    if (!parts) return null;
    const todayDow = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
    if (weekday[3] && weekday[3] !== 'tuan nay') {
      // Monday-based weeks: Monday of next week, then the requested day.
      const toNextMonday = (8 - todayDow) % 7 || 7;
      return addSolarDays(today, toNextMonday + ((target + 6) % 7));
    }
    return addSolarDays(today, (target - todayDow + 7) % 7);
  }
  if (take(folded, new RegExp(`${B}(?:tuan sau|tuan toi|next week)${E}`), consumed)) {
    return addSolarDays(today, 7);
  }
  return null;
}

function parseTime(folded: string, consumed: Span[]): { hour: number; minute: number } | null {
  // "9-11h sáng": a range starts at its first hour (the end is not kept).
  const range = take(
    folded,
    new RegExp(
      `${B}(?:tu )?(\\d{1,2})(?: ?(?:h|gio))? ?(?:-|–|den) ?\\d{1,2} ?(?:h|gio)(?: (sang|trua|chieu|toi|dem))?${E}`,
    ),
    consumed,
  );
  const match = range
    ? null
    : take(
        folded,
        new RegExp(
          `${B}(?:luc )?(\\d{1,2})(?: ?(?:h|gio)(?: ?(\\d{1,2}|ruoi)(?: ?phut)?)?|:(\\d{2}))(?: (sang|trua|chieu|toi|dem))?${E}`,
        ),
        consumed,
      );
  const found = range ?? match;
  if (!found) return null;
  let hour = Number(found[1]);
  const minuteText = match?.[2] ?? match?.[3];
  const minute = minuteText === 'ruoi' ? 30 : minuteText ? Number(minuteText) : 0;
  const period = range ? range[2] : match?.[4];
  if ((period === 'chieu' || period === 'toi') && hour < 12) hour += 12;
  if (period === 'trua' && hour < 11) hour += 12;
  if (period === 'dem') hour = hour === 12 ? 0 : hour >= 6 && hour < 12 ? hour + 12 : hour;
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

const CATEGORY_HINTS: Array<[EventCategory, RegExp]> = [
  ['BIRTHDAY', new RegExp(`${B}(?:sinh nhat|thoi noi|birthday)${E}`)],
  ['ANNIVERSARY', new RegExp(`${B}(?:ky niem|anniversary)${E}`)],
  ['TRAVEL', new RegExp(`${B}(?:du lich|chuyen di|nghi duong|di choi|phuot|trip)${E}`)],
  [
    'DEADLINE',
    new RegExp(
      `${B}(?:han chot|han nop|deadline|dong tien|thanh toan|tra no|dong hoc phi|nop thue)${E}`,
    ),
  ],
  [
    'APPOINTMENT',
    new RegExp(
      `${B}(?:kham|bac si|nha si|nha khoa|hen|gap|hop|phong van|cat toc|appointment|meeting)${E}`,
    ),
  ],
];

/** Command words, fillers and connectives removed from the title. */
const LEADING_FILLER = new RegExp(
  `^(?:(?:xin|hay|vui long|please|giup (?:toi|minh|em)|cho (?:toi|minh)|nhac nho|nhac|bao|them|tao|dat lich|dat nhac|len lich|ghi nho|ghi chu|luu|su kien|vao lich|toi|minh|em|remind me|remind|add|create|to)${E}[\\s,.:;-]*)+`,
);
const TRAILING_FILLER = new RegExp(
  `(?:[\\s,.:;-]*${B}(?:vao lich|vao|luc|ngay|va|nhe|di|giup toi|giup minh|cho toi|cho minh|on|at)${E})+[\\s,.:;!?-]*$`,
);

function cleanTitle(original: string, folded: string, consumed: Span[]): string {
  let kept = '';
  let keptFolded = '';
  for (let index = 0; index < original.length; index += 1) {
    const removed = consumed.some((span) => index >= span.start && index < span.end);
    kept += removed ? ' ' : original[index];
    keptFolded += removed ? ' ' : folded[index];
  }
  const collapse = (value: string) => value.replace(/\s+/g, ' ');
  let title = collapse(kept);
  let titleFolded = collapse(keptFolded);
  // Strip fillers on the folded copy and apply the same cut to the original (same length).
  for (const pattern of [LEADING_FILLER, TRAILING_FILLER]) {
    const trimmedStart = titleFolded.length - titleFolded.trimStart().length;
    title = title.slice(trimmedStart);
    titleFolded = titleFolded.slice(trimmedStart);
    const match = pattern.exec(titleFolded);
    if (match) {
      title = title.slice(0, match.index) + title.slice(match.index + match[0].length);
      titleFolded =
        titleFolded.slice(0, match.index) + titleFolded.slice(match.index + match[0].length);
    }
  }
  title = title.replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, '').trim();
  return title ? title.charAt(0).toLocaleUpperCase('vi-VN') + title.slice(1) : '';
}

/** What may remain of a bare holiday request once the holiday, year and fillers are gone. */
const HOLIDAY_LEFTOVER = new RegExp(`^(?:(?:le|ngay|dip|tet)${E}\\s*)*$`);

function resolveHolidayYear(
  folded: string,
  today: string,
  slug: string,
  consumed: Span[],
): { holiday: CatalogHoliday | null; inferred: boolean } {
  const todayYear = Number(today.slice(0, 4));
  // Any stated year counts ("Tết 2299" is unresolved, not next year); "2000k" is money.
  const explicit = take(folded, new RegExp(`${B}(\\d{4})${E}`), consumed);
  if (explicit) return { holiday: catalogHolidayFor(slug, Number(explicit[1])), inferred: false };
  if (take(folded, new RegExp(`${B}nam nay${E}`), consumed)) {
    return { holiday: catalogHolidayFor(slug, todayYear), inferred: false };
  }
  if (take(folded, new RegExp(`${B}(?:nam sau|nam toi)${E}`), consumed)) {
    return { holiday: catalogHolidayFor(slug, todayYear + 1), inferred: false };
  }
  for (const year of [todayYear, todayYear + 1]) {
    if (!isCatalogYear(year)) continue;
    const holiday = catalogHolidayFor(slug, year);
    if (holiday && holiday.startDate >= today) return { holiday, inferred: true };
  }
  return { holiday: null, inferred: true };
}

/** True when the draft cannot be confirmed as-is (missing title/time or low confidence). */
export function draftNeedsReview(input: {
  title: string;
  startAt: Date | null;
  endAt: Date | null;
  warnings: readonly string[];
}): boolean {
  return (
    !input.title.trim() ||
    input.startAt === null ||
    input.endAt === null ||
    input.warnings.includes('LOW_CONFIDENCE')
  );
}

/**
 * UTC instants for a parsed draft in the user's timezone: all-day spans use
 * local midnights (end exclusive), timed events last the assumed duration,
 * and an unresolved date stays `null` (never guessed).
 */
export function draftInstants(
  parsed: Pick<ParsedEventDraft, 'startDate' | 'endDate' | 'startTime'>,
  timeZone: string,
): { startAt: Date | null; endAt: Date | null } {
  if (!parsed.startDate || !parsed.endDate) return { startAt: null, endAt: null };
  if (!parsed.startTime) return allDayBounds(parsed.startDate, parsed.endDate, timeZone);
  const startAt = zonedToUtc(
    { ...parseDateParts(parsed.startDate), ...parsed.startTime },
    timeZone,
  );
  return {
    startAt,
    endAt: new Date(startAt.getTime() + ASSUMED_TIMED_DURATION_MINUTES * 60_000),
  };
}

/** Warnings an explicit user edit of the field resolves. */
const CLEARED_BY_EDIT: Array<[keyof UpdateEventDraftInput, AgentEventDraftWarning[]]> = [
  ['startAt', ['YEAR_INFERRED', 'DATE_UNRESOLVED', 'HOLIDAY_DATE_UNRESOLVED']],
  ['endAt', ['YEAR_INFERRED', 'DATE_UNRESOLVED', 'HOLIDAY_DATE_UNRESOLVED', 'DURATION_ASSUMED']],
  ['reminderMinutesBefore', ['REMINDER_DEFAULTED']],
  ['title', ['TRUNCATED']],
];

/** Recomputes warnings after a PATCH: edited fields clear theirs; a missing time re-adds `DATE_UNRESOLVED`. */
export function recomputeDraftWarnings(
  current: readonly string[],
  edit: UpdateEventDraftInput,
  startAt: Date | null,
  endAt: Date | null,
): AgentEventDraftWarning[] {
  const cleared = new Set<string>(
    CLEARED_BY_EDIT.flatMap(([field, warnings]) => (edit[field] !== undefined ? warnings : [])),
  );
  const next = current.filter((warning) => !cleared.has(warning)) as AgentEventDraftWarning[];
  const unresolved = next.includes('DATE_UNRESOLVED') || next.includes('HOLIDAY_DATE_UNRESOLVED');
  if ((startAt === null || endAt === null) && !unresolved) next.push('DATE_UNRESOLVED');
  return next;
}

/** Parses one free-form request against the user's local `today` (`YYYY-MM-DD`). */
export function parseEventDraftText(text: string, today: string): ParsedEventDraft {
  const original = text.normalize('NFC').trim();
  const folded = fold(original);
  const consumed: Span[] = [];
  const warnings: AgentEventDraftWarning[] = [];

  const reminder = parseReminder(folded, consumed);
  if (!reminder || reminder.warning) warnings.push('REMINDER_DEFAULTED');
  const reminderMinutesBefore = reminder ? reminder.minutes : HOLIDAY_DEFAULT_REMINDER_MINUTES;

  const alias = matchCatalogAlias(folded);
  const holidayConsumed: Span[] = alias
    ? [...consumed, { start: alias.index, end: alias.index + alias.length }]
    : [];
  const holidayYear = alias ? resolveHolidayYear(folded, today, alias.slug, holidayConsumed) : null;
  // Only a bare holiday request becomes the catalog holiday: "tiệc Giáng sinh công ty 23/12"
  // or "mua bánh trung thu" are the user's own events (with their own date, or none).
  const isHolidayRequest =
    alias !== null &&
    parseDate(folded, today, [...holidayConsumed]) === null &&
    parseTime(folded, [...holidayConsumed]) === null &&
    HOLIDAY_LEFTOVER.test(fold(cleanTitle(original, folded, holidayConsumed)));
  if (alias && holidayYear && isHolidayRequest) {
    const { holiday, inferred } = holidayYear;
    if (!holiday) warnings.push('HOLIDAY_DATE_UNRESOLVED');
    else if (inferred) warnings.push('YEAR_INFERRED');
    return {
      title: alias.name,
      category: 'HOLIDAY',
      allDay: true,
      startDate: holiday?.startDate ?? null,
      endDate: holiday?.endDate ?? null,
      startTime: null,
      reminderMinutesBefore,
      holiday,
      description: holiday?.description ?? null,
      warnings,
    };
  }

  const startDate = parseDate(folded, today, consumed);
  const startTime = parseTime(folded, consumed);
  // The parser never reads an end, so every resolved date gets the default length.
  warnings.push(startDate ? 'DURATION_ASSUMED' : 'DATE_UNRESOLVED');

  let title = cleanTitle(original, folded, consumed);
  if (title.length > TITLE_MAX) {
    title = title.slice(0, TITLE_MAX).trimEnd();
    warnings.push('TRUNCATED');
  }
  const titleFolded = fold(title);
  const category = CATEGORY_HINTS.find(([, pattern]) => pattern.test(titleFolded))?.[0] ?? 'OTHER';

  return {
    title,
    category,
    allDay: startTime === null,
    startDate,
    endDate: startDate,
    startTime,
    reminderMinutesBefore,
    holiday: null,
    description: null,
    warnings,
  };
}
