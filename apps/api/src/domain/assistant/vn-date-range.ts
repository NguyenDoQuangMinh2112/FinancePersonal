/**
 * Deterministic Vietnamese relative-date resolution for the Milo assistant.
 * Pure (no Nest/Prisma imports) so both the LLM tool-arg override layer and the
 * zero-cost rules fallback share exactly the same calendar math. All returned
 * dates are inclusive `YYYY-MM-DD` strings in the user's local calendar.
 */

export interface DateRangeResult {
  fromDate: string;
  toDate: string;
  /** Short Vietnamese label shown in summary cards, e.g. "Hôm nay", "3 ngày trước". */
  label: string;
}

export interface ResolvedMonth {
  year: number;
  month: number;
  label: string;
}

export interface ResolvedComparison {
  label: string;
  periodA: DateRangeResult;
  periodB: DateRangeResult;
  kind: 'month' | 'week';
}

export function normalizeVnText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

function parseDateOnlyParts(dateOnly: string): { year: number; month: number; day: number } {
  return {
    year: Number(dateOnly.slice(0, 4)),
    month: Number(dateOnly.slice(5, 7)),
    day: Number(dateOnly.slice(8, 10)),
  };
}

function formatParts(year: number, month: number, day: number): string {
  const date = new Date(Date.UTC(year, month - 1, day));
  return `${date.getUTCFullYear().toString().padStart(4, '0')}-${pad2(
    date.getUTCMonth() + 1,
  )}-${pad2(date.getUTCDate())}`;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDaysDateOnly(dateOnly: string, days: number): string {
  const date = new Date(`${dateOnly}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear().toString().padStart(4, '0')}-${pad2(
    date.getUTCMonth() + 1,
  )}-${pad2(date.getUTCDate())}`;
}

/** Monday = 0 ... Sunday = 6. */
export function mondayFirstWeekdayIndex(dateOnly: string): number {
  const day = new Date(`${dateOnly}T00:00:00.000Z`).getUTCDay();
  return (day + 6) % 7;
}

/** Monday of the week containing `dateOnly`. */
export function startOfWeekMonday(dateOnly: string): string {
  return addDaysDateOnly(dateOnly, -mondayFirstWeekdayIndex(dateOnly));
}

export function weekdayLabelVi(dateOnly: string): string {
  const day = new Date(`${dateOnly}T00:00:00.000Z`).getUTCDay();
  const labels = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  return labels[day] ?? 'Thứ Hai';
}

/** E.g. `Thứ Hai, ngày 2026-12-21` — used verbatim in the system prompt. */
export function vnTodayLabel(todayLocal: string): string {
  return `${weekdayLabelVi(todayLocal)}, ngày ${todayLocal}`;
}

function monthRange(year: number, month: number): { fromDate: string; toDate: string } {
  const fromDate = formatParts(year, month, 1);
  const toDate = formatParts(year, month, daysInMonth(year, month));
  return { fromDate, toDate };
}

function previousMonth(year: number, month: number): { year: number; month: number } {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = ((index % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

/**
 * Extracts explicit calendar dates (ISO `YYYY-MM-DD`, dd/mm[/yyyy] or
 * "ngày D tháng M [năm YYYY]") from a normalized message.
 */
function extractExplicitDates(
  normalized: string,
  today: { year: number; month: number; day: number },
): Array<{ date: string; index: number; endIndex: number }> {
  const found: Array<{ date: string; index: number; endIndex: number }> = [];
  const overlaps = (index: number, length: number) =>
    found.some((entry) => index < entry.endIndex && entry.index < index + length);

  const isoPattern = /(?:^|[^0-9])(\d{4})-(\d{2})-(\d{2})(?![0-9])/g;
  let match: RegExpExecArray | null;
  while ((match = isoPattern.exec(normalized)) !== null) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!isValidCalendarDate(year, month, day)) continue;
    const index = match.index + match[0].indexOf(match[1] ?? '');
    const endIndex = match.index + match[0].length;
    if (overlaps(index, endIndex - index)) continue;
    found.push({ date: formatParts(year, month, day), index, endIndex });
  }

  const wordsPattern =
    /(?:^|[^a-z0-9])ngay\s+(\d{1,2})\s+thang\s+(\d{1,2})(?:\s+nam\s+(\d{4}))?(?![a-z0-9])/g;
  while ((match = wordsPattern.exec(normalized)) !== null) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = match[3] ? Number(match[3]) : today.year;
    if (!isValidCalendarDate(year, month, day)) continue;
    const index = match.index + match[0].indexOf('ngay');
    const endIndex = match.index + match[0].length;
    if (overlaps(index, endIndex - index)) continue;
    found.push({ date: formatParts(year, month, day), index, endIndex });
  }

  const numericPattern = /(?:^|[^0-9])(\d{1,2})[/](\d{1,2})(?:[/](\d{2,4}))?(?![0-9])/g;
  while ((match = numericPattern.exec(normalized)) !== null) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    let year = match[3] ? Number(match[3]) : today.year;
    if (match[3] && match[3].length === 2) year += 2000;
    if (!isValidCalendarDate(year, month, day)) continue;
    const index = match.index + match[0].indexOf(match[1] ?? '');
    const endIndex = match.index + match[0].length;
    if (overlaps(index, endIndex - index)) continue;
    found.push({ date: formatParts(year, month, day), index, endIndex });
  }

  return found.sort((a, b) => a.index - b.index);
}

/**
 * Resolves a Vietnamese relative/explicit date expression into an inclusive
 * `[fromDate, toDate]` range.
 *
 * Semantics:
 * - `hôm nay` / `trong ngày` → today..today
 * - `hôm qua` → yesterday..yesterday
 * - `N ngày trước` → exactly day T-N (single day)
 * - `N ngày qua` / `N ngày gần đây` / `N ngày vừa qua` → T-(N-1)..T (last N days incl. today)
 * - `tuần này` / `trong tuần` → Monday..today
 * - `tuần trước` → previous Monday..Sunday
 * - `tháng này` → 1st..today
 * - `tháng trước` → full previous month
 */
export function resolveVnDateRange(
  message: string,
  todayLocal: string,
): DateRangeResult | null {
  const normalized = normalizeVnText(message);
  const today = parseDateOnlyParts(todayLocal);
  const hasPhrase = (phrase: string) =>
    new RegExp(`(?:^|[^a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`).test(
      normalized,
    );

  // Explicit calendar dates win over relative phrases ("từ 1/12 đến 10/12", "ngày 20/12").
  const explicit = extractExplicitDates(normalized, today);
  if (explicit.length >= 2 && hasPhrase('tu')) {
    const first = explicit[0]!;
    const second = explicit[1]!;
    const fromDate = first.date <= second.date ? first.date : second.date;
    const toDate = first.date <= second.date ? second.date : first.date;
    return { fromDate, toDate, label: `${fromDate} đến ${toDate}` };
  }
  if (explicit.length >= 1) {
    const date = explicit[0]!.date;
    const [y, m, d] = date.split('-');
    return { fromDate: date, toDate: date, label: `Ngày ${d}/${m}/${y}` };
  }

  const dayCount = /(?:^|[^a-z0-9])(\d{1,4})\s*ngay\s*(truoc|qua|gan day|vua qua|nay)(?![a-z0-9])/.exec(
    normalized,
  );
  if (dayCount) {
    const count = Number(dayCount[1]);
    const kind = dayCount[2]!;
    if (Number.isFinite(count) && count >= 1 && count <= 3660) {
      if (kind === 'truoc') {
        const date = addDaysDateOnly(todayLocal, -count);
        return { fromDate: date, toDate: date, label: `${count} ngày trước` };
      }
      const fromDate = addDaysDateOnly(todayLocal, -(count - 1));
      return { fromDate, toDate: todayLocal, label: `${count} ngày qua` };
    }
  }

  if (hasPhrase('hom kia')) {
    const date = addDaysDateOnly(todayLocal, -2);
    return { fromDate: date, toDate: date, label: 'Hôm kia' };
  }
  if (hasPhrase('hom qua') || hasPhrase('toi qua')) {
    const date = addDaysDateOnly(todayLocal, -1);
    return { fromDate: date, toDate: date, label: 'Hôm qua' };
  }
  if (hasPhrase('ngay mai') || hasPhrase('sang mai') || hasPhrase('chieu mai')) {
    const date = addDaysDateOnly(todayLocal, 1);
    return { fromDate: date, toDate: date, label: 'Ngày mai' };
  }
  if (hasPhrase('hom nay') || hasPhrase('trong ngay') || hasPhrase('ngay hom nay')) {
    return { fromDate: todayLocal, toDate: todayLocal, label: 'Hôm nay' };
  }

  if (hasPhrase('tuan truoc')) {
    const monday = startOfWeekMonday(addDaysDateOnly(todayLocal, -7));
    return {
      fromDate: monday,
      toDate: addDaysDateOnly(monday, 6),
      label: 'Tuần trước',
    };
  }
  if (hasPhrase('tuan nay') || hasPhrase('trong tuan') || hasPhrase('tuan')) {
    return {
      fromDate: startOfWeekMonday(todayLocal),
      toDate: todayLocal,
      label: 'Tuần này',
    };
  }

  if (hasPhrase('thang truoc')) {
    const prev = previousMonth(today.year, today.month);
    return { ...monthRange(prev.year, prev.month), label: 'Tháng trước' };
  }
  if (hasPhrase('thang nay') || hasPhrase('trong thang') || hasPhrase('thang')) {
    return {
      fromDate: formatParts(today.year, today.month, 1),
      toDate: todayLocal,
      label: 'Tháng này',
    };
  }

  if (hasPhrase('nam truoc')) {
    return {
      fromDate: `${today.year - 1}-01-01`,
      toDate: `${today.year - 1}-12-31`,
      label: 'Năm trước',
    };
  }
  if (hasPhrase('nam nay')) {
    return { fromDate: `${today.year}-01-01`, toDate: todayLocal, label: 'Năm nay' };
  }

  return null;
}

/** Resolves "tháng này" / "tháng trước" / "tháng 12[/2026]" for budget queries. */
export function resolveVnMonth(message: string, todayLocal: string): ResolvedMonth | null {
  const normalized = normalizeVnText(message);
  const today = parseDateOnlyParts(todayLocal);
  const hasPhrase = (phrase: string) =>
    new RegExp(`(?:^|[^a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`).test(
      normalized,
    );

  if (hasPhrase('thang truoc')) {
    const prev = previousMonth(today.year, today.month);
    return {
      ...prev,
      label: `Tháng ${prev.month}/${prev.year}`,
    };
  }
  const explicit = /(?:^|[^a-z0-9])(\d{4})-(\d{2})(?![0-9])/.exec(normalized);
  if (explicit) {
    const year = Number(explicit[1]);
    const month = Number(explicit[2]);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
      return { year, month, label: `Tháng ${month}/${year}` };
    }
  }
  const numbered = /(?:^|[^a-z0-9])thang\s+(\d{1,2})(?:\s*(?:nam|\/)\s*(\d{4}))?(?![a-z0-9])/.exec(
    normalized,
  );
  if (numbered) {
    const month = Number(numbered[1]);
    const year = numbered[2] ? Number(numbered[2]) : today.year;
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
      return { year, month, label: `Tháng ${month}/${year}` };
    }
  }
  if (hasPhrase('thang nay') || hasPhrase('trong thang') || hasPhrase('thang')) {
    return {
      year: today.year,
      month: today.month,
      label: `Tháng ${today.month}/${today.year}`,
    };
  }
  return null;
}

/**
 * Resolves comparison ranges: periodA is the recent/current period, periodB the
 * baseline being compared against. Supports month (default: this month to date
 * vs the same day window of last month, clamped) and week (this week vs last).
 */
export function resolveVnComparison(
  message: string,
  todayLocal: string,
): ResolvedComparison | null {
  const normalized = normalizeVnText(message);
  const today = parseDateOnlyParts(todayLocal);
  const hasPhrase = (phrase: string) =>
    new RegExp(`(?:^|[^a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`).test(
      normalized,
    );

  // Any comparison phrase ("so sánh", "so với", "với", "hơn", "kém"...) must be
  // present: a plain "chi tiêu tháng trước" / "tuần trước" is a period lookup,
  // not a comparison against the current period.
  const compares =
    /(?:^|[^a-z0-9])(so sanh|so voi|voi|hon|kem|chenh lech|tang hay giam)(?![a-z0-9])/.test(
      normalized,
    );
  const mentionsWeek =
    hasPhrase('tuan nay') || hasPhrase('tuan truoc') || hasPhrase('trong tuan');
  const mentionsMonth =
    hasPhrase('thang nay') || hasPhrase('thang truoc') || hasPhrase('trong thang');

  if (mentionsWeek && compares) {
    const currentMonday = startOfWeekMonday(todayLocal);
    const prevMonday = addDaysDateOnly(currentMonday, -7);
    const dayOffset = mondayFirstWeekdayIndex(todayLocal);
    return {
      label: 'Tuần này so với tuần trước',
      kind: 'week',
      periodA: {
        fromDate: currentMonday,
        toDate: todayLocal,
        label: 'Tuần này',
      },
      periodB: {
        fromDate: prevMonday,
        toDate: addDaysDateOnly(prevMonday, dayOffset),
        label: 'Tuần trước',
      },
    };
  }

  if (mentionsMonth && compares) {
    const prev = shiftMonth(today.year, today.month, -1);
    const prevLastDay = daysInMonth(prev.year, prev.month);
    const clampedDay = Math.min(today.day, prevLastDay);
    return {
      label: 'Tháng này so với tháng trước',
      kind: 'month',
      periodA: {
        fromDate: formatParts(today.year, today.month, 1),
        toDate: todayLocal,
        label: 'Tháng này',
      },
      periodB: {
        fromDate: formatParts(prev.year, prev.month, 1),
        toDate: formatParts(prev.year, prev.month, clampedDay),
        label: 'Tháng trước',
      },
    };
  }

  return null;
}
