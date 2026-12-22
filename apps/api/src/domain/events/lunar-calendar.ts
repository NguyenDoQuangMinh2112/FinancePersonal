/**
 * Pure TypeScript conversion between the Gregorian (solar) and Vietnamese
 * lunisolar calendars, using the astronomical algorithm by Hồ Ngọc Đức
 * (UTC+7, Vietnam Standard Time). No external libraries, no clock reads, no
 * network — the same input always yields the same date so lunar holidays are
 * computed deterministically on the backend and never guessed by an LLM.
 */

export const VN_TIMEZONE_OFFSET = 7;

const PI = Math.PI;
const SYNODIC_MONTH = 29.530588853;

export interface SolarDate {
  year: number;
  month: number;
  day: number;
}

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  leap: boolean;
}

function int(value: number): number {
  return Math.floor(value);
}

/** Julian Day Number for a Gregorian date at noon. */
export function jdFromDate(day: number, month: number, year: number): number {
  const a = int((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  let jd =
    day + int((153 * m + 2) / 5) + 365 * y + int(y / 4) - int(y / 100) + int(y / 400) - 32045;
  if (jd < 2299161) {
    jd = day + int((153 * m + 2) / 5) + 365 * y + int(y / 4) - 32083;
  }
  return jd;
}

/** Gregorian date from a Julian Day Number. */
export function jdToDate(julianDay: number): SolarDate {
  let b: number;
  let c: number;
  if (julianDay > 2299160) {
    const a = julianDay + 32044;
    b = int((4 * a + 3) / 146097);
    c = a - int((b * 146097) / 4);
  } else {
    b = 0;
    c = julianDay + 32082;
  }
  const d = int((4 * c + 3) / 1461);
  const e = c - int((1461 * d) / 4);
  const m = int((5 * e + 2) / 153);
  return {
    day: e - int((153 * m + 2) / 5) + 1,
    month: m + 3 - 12 * int(m / 10),
    year: b * 100 + d - 4800 + int(m / 10),
  };
}

/** Julian Day Number (at 0h UT) of the k-th new moon after 1900 Jan 1. */
function newMoon(k: number): number {
  const t = k / 1236.85;
  const t2 = t * t;
  const t3 = t2 * t;
  const dr = PI / 180;

  let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3;
  jd1 += 0.00033 * Math.sin((166.56 + 132.87 * t - 0.009173 * t2) * dr);

  const m = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
  const mPrime = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
  const f = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;

  let c1 = (0.1734 - 0.000393 * t) * Math.sin(m * dr) + 0.0021 * Math.sin(2 * dr * m);
  c1 -= 0.4068 * Math.sin(mPrime * dr) + 0.0161 * Math.sin(dr * 2 * mPrime);
  c1 -= 0.0004 * Math.sin(dr * 3 * mPrime);
  c1 += 0.0104 * Math.sin(dr * 2 * f) - 0.0051 * Math.sin(dr * (m + mPrime));
  c1 -= 0.0074 * Math.sin(dr * (m - mPrime)) + 0.0004 * Math.sin(dr * (2 * f + m));
  c1 -= 0.0004 * Math.sin(dr * (2 * f - m)) - 0.0006 * Math.sin(dr * (2 * f + mPrime));
  c1 += 0.001 * Math.sin(dr * (2 * f - mPrime)) + 0.0005 * Math.sin(dr * (2 * mPrime + m));

  const deltaT =
    t < -11
      ? 0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3
      : -0.000278 + 0.000265 * t + 0.000262 * t2;
  return jd1 + c1 - deltaT;
}

function sunLongitude(jdn: number): number {
  const t = (jdn - 2451545.0) / 36525;
  const t2 = t * t;
  const dr = PI / 180;

  const m = 357.5291 + 35999.0503 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
  const l0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
  let dl = (1.9146 - 0.004817 * t - 0.000014 * t2) * Math.sin(dr * m);
  dl += (0.019993 - 0.000101 * t) * Math.sin(dr * 2 * m) + 0.00029 * Math.sin(dr * 3 * m);
  const l = (l0 + dl) * dr;
  return l - PI * 2 * int(l / (PI * 2));
}

/** Zodiac arc index 0..11 at local midnight for the given Julian Day Number. */
function getSunLongitude(dayNumber: number, timeZone: number): number {
  return int((sunLongitude(dayNumber - 0.5 - timeZone / 24) / PI) * 6);
}

/** Local Julian Day Number of the start of lunar month k. */
function getNewMoonDay(k: number, timeZone: number): number {
  return int(newMoon(k) + 0.5 + timeZone / 24);
}

/** Julian Day Number of the last day of lunar month 11 of lunar year `year`. */
function getLunarMonth11(year: number, timeZone: number): number {
  const off = jdFromDate(31, 12, year) - 2415021;
  let nm = int(off / SYNODIC_MONTH);
  const sunLong = getSunLongitude(getNewMoonDay(nm, timeZone), timeZone);
  if (sunLong >= 10) nm -= 1;
  return getNewMoonDay(nm, timeZone);
}

function getLeapMonthOffset(a11: number, timeZone: number): number {
  let k = int((a11 - 2415021.076998695) / SYNODIC_MONTH + 0.5);
  if (k < 0) k = 0;
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i += 1;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

/**
 * Converts a Gregorian date to its Vietnamese lunar calendar date.
 * `timeZone` is the UTC offset in hours (default +7 for Vietnam).
 */
export function solarToLunar(
  day: number,
  month: number,
  year: number,
  timeZone = VN_TIMEZONE_OFFSET,
): LunarDate {
  const dayNumber = jdFromDate(day, month, year);
  const k = int((dayNumber - 2415021.076998695) / SYNODIC_MONTH);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, timeZone);
  }

  let a11 = getLunarMonth11(year, timeZone);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = year;
    a11 = getLunarMonth11(year - 1, timeZone);
  } else {
    lunarYear = year + 1;
    b11 = getLunarMonth11(year + 1, timeZone);
  }

  const lunarDay = dayNumber - monthStart + 1;
  const diff = int((monthStart - a11) / 29);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) {
    lunarYear -= 1;
  }
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: lunarLeap };
}

/**
 * Converts a Vietnamese lunar date to Gregorian. Returns `null` when a leap
 * month is requested that does not exist in that lunar year.
 */
export function lunarToSolar(
  day: number,
  month: number,
  year: number,
  leap = false,
  timeZone = VN_TIMEZONE_OFFSET,
): SolarDate | null {
  let a11: number;
  let b11: number;
  if (month < 11) {
    a11 = getLunarMonth11(year - 1, timeZone);
    b11 = getLunarMonth11(year, timeZone);
  } else {
    a11 = getLunarMonth11(year, timeZone);
    b11 = getLunarMonth11(year + 1, timeZone);
  }

  const k = int(0.5 + (a11 - 2415021.076998695) / SYNODIC_MONTH);
  let off = month - 11;
  if (off < 0) off += 12;

  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, timeZone);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (leap && month !== leapMonth) {
      return null;
    }
    if (!leap && off >= leapOff) {
      off += 1;
    }
  } else if (leap) {
    return null;
  }

  const monthStart = getNewMoonDay(k + off, timeZone);
  return jdToDate(monthStart + day - 1);
}

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

function pad4(value: number): string {
  return value.toString().padStart(4, '0');
}

/** Formats `{ year, month, day }` as a `YYYY-MM-DD` date-only key. */
export function formatSolarDate(date: SolarDate): string {
  return `${pad4(date.year)}-${pad2(date.month)}-${pad2(date.day)}`;
}

/** Parses a strict `YYYY-MM-DD` date-only key into Gregorian parts, or null. */
export function parseSolarDate(value: string): SolarDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Adds calendar days to a `YYYY-MM-DD` key without timezone drift. */
export function addSolarDays(dateOnly: string, days: number): string {
  const parts = parseSolarDate(dateOnly);
  if (!parts) return dateOnly;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  date.setUTCDate(date.getUTCDate() + days);
  return formatSolarDate({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  });
}

/** Whole calendar days from `fromDate` to `toDate` (positive when `toDate` is later). */
export function daysBetweenSolarDates(fromDate: string, toDate: string): number {
  const from = parseSolarDate(fromDate);
  const to = parseSolarDate(toDate);
  if (!from || !to) return 0;
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}
