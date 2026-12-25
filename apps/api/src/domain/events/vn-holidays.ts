import type { EventCategory, MiloMood } from '@finmate/contracts';
import {
  addSolarDays,
  daysBetweenSolarDates,
  formatSolarDate,
  lunarToSolar,
  parseSolarDate,
  solarToLunar,
  type SolarDate,
} from './lunar-calendar';

/**
 * Deterministic Vietnamese solar + lunar holiday engine.
 *
 * Every date is computed on the backend from the astronomical lunar calendar;
 * the LLM never guesses or calculates a holiday date. The engine is pure (no
 * clock reads, no I/O), so the same window always returns the same holidays.
 */

export interface HolidayTemplate {
  /** Stable Gregorian-year key, e.g. `noel-2026`, `tet-am-2027`. */
  key: string;
  title: string;
  /** Local date-only key (`YYYY-MM-DD`). */
  date: string;
  /** Human-readable lunar date, e.g. `15/8 ÂL` (omitted for solar holidays). */
  lunarLabel?: string;
  category: EventCategory;
  miloMood: MiloMood;
  defaultChecklist: string[];
}

export interface UpcomingHoliday extends HolidayTemplate {
  /** Whole calendar days from the query date (0 = today). */
  daysUntil: number;
}

export interface UpcomingHolidaysInput {
  /** Local date-only key of "today" in the user's timezone. */
  fromDate: string;
  /** Window length in days, inclusive of `fromDate`. */
  days: number;
}

export const DEFAULT_HOLIDAY_WINDOW_DAYS = 90;

const TET_CHECKLIST = [
  'Dọn dẹp và trang trí nhà cửa',
  'Mua vé tàu/xe về quê',
  'Chuẩn bị mâm cỗ Tết',
  'Lên danh sách và chuẩn bị lì xì',
  'Mua quà biếu họ hàng',
];

const TET_EVE_CHECKLIST = [
  'Chuẩn bị mâm cỗ cúng Giao thừa',
  'Dọn dẹp nhà cửa đón năm mới',
  'Sắp xếp lịch về quê',
  'Chuẩn bị lì xì và quà biếu',
];

const TET_SECOND_CHECKLIST = [
  'Lên lịch chúc Tết họ hàng',
  'Chuẩn bị phong bao lì xì',
  'Sắp xếp lịch đi chơi Tết',
  'Chuẩn bị quà biếu họ hàng',
];

const TET_THIRD_CHECKLIST = [
  'Lên lịch tiễn khách và đi chơi',
  'Kiểm tra chi tiêu Tết',
  'Nghỉ ngơi trước khi đi làm lại',
  'Chuẩn bị hành lý nếu đi du lịch Tết',
];

const VALENTINE_CHECKLIST = [
  'Chọn quà cho người thương',
  'Đặt bàn nhà hàng hoặc lên kế hoạch hẹn hò',
  'Đặt ngân sách quà tặng',
  'Chuẩn bị thiệp hoặc lời nhắn',
];

const WOMEN_DAY_CHECKLIST = [
  'Chọn hoa hoặc quà tặng',
  'Đặt lịch ăn tối',
  'Gửi lời chúc tới mẹ và chị em',
  'Dự trù ngân sách quà tặng',
];

const REUNIFICATION_CHECKLIST = [
  'Lên kế hoạch nghỉ lễ',
  'Đặt vé tàu/xe/máy bay nếu đi xa',
  'Chuẩn bị ngân sách du lịch',
  'Sắp xếp công việc trước kỳ nghỉ',
];

const LABOUR_DAY_CHECKLIST = [
  'Lên kế hoạch nghỉ lễ',
  'Dự trù chi phí đi chơi',
  'Mua sắm đồ cần thiết',
  'Nghỉ ngơi và dành thời gian cho gia đình',
];

const CHILDREN_DAY_CHECKLIST = [
  'Chọn quà cho trẻ em trong nhà',
  'Lên kế hoạch đi chơi',
  'Dự trù ngân sách quà và hoạt động',
  'Chuẩn bị bánh kẹo',
];

const NATIONAL_DAY_CHECKLIST = [
  'Lên kế hoạch nghỉ lễ',
  'Treo cờ Tổ quốc',
  'Dự trù chi phí đi chơi',
  'Sắp xếp công việc trước kỳ nghỉ',
];

const VIETNAM_WOMEN_DAY_CHECKLIST = [
  'Chọn quà tặng mẹ, vợ hoặc người thương',
  'Đặt hoa',
  'Lên kế hoạch bữa tối',
  'Dự trù ngân sách quà tặng',
];

const HALLOWEEN_CHECKLIST = [
  'Chuẩn bị trang phục hóa trang',
  'Mua bánh kẹo cho khách nhỏ',
  'Lên kế hoạch dự tiệc',
  'Trang trí nhà cửa',
];

const TEACHERS_DAY_CHECKLIST = [
  'Chọn quà hoặc hoa tặng thầy cô',
  'Viết thiệp cảm ơn',
  'Lên danh sách thầy cô cần ghé thăm',
  'Dự trù ngân sách quà tặng',
];

const NOEL_CHECKLIST = [
  'Trang trí cây thông và nhà cửa',
  'Chuẩn bị quà Giáng sinh',
  'Lên thực đơn tiệc đêm Noel',
  'Dự trù ngân sách quà tặng',
];

const CHRISTMAS_DAY_CHECKLIST = [
  'Lên kế hoạch đi chơi Giáng sinh',
  'Chuẩn bị quà cho gia đình',
  'Đặt bàn nhà hàng hoặc quán cà phê',
  'Dự trù chi phí ngày lễ',
];

const NEW_YEAR_EVE_CHECKLIST = [
  'Lên kế hoạch đón năm mới',
  'Chuẩn bị tiệc hoặc đi chơi',
  'Dự trù ngân sách năm mới',
  'Gửi lời chúc tới gia đình và bạn bè',
];

const NEW_YEAR_CHECKLIST = [
  'Lên mục tiêu tài chính cho năm mới',
  'Dự trù ngân sách cho các dự định',
  'Sắp xếp lịch nghỉ lễ',
  'Dành thời gian cho gia đình',
];

const RAM_CHECKLIST = [
  'Chuẩn bị mâm cỗ Rằm',
  'Mua hoa quả và đồ cúng',
  'Dọn dẹp bàn thờ',
  'Lên kế hoạch sum họp gia đình',
];

const HUNG_KINGS_CHECKLIST = [
  'Lên kế hoạch nghỉ lễ',
  'Tìm hiểu hoạt động tại đền Hùng',
  'Dự trù chi phí đi lại',
  'Sắp xếp công việc trước kỳ nghỉ',
];

const DOAN_NGO_CHECKLIST = [
  'Chuẩn bị mâm cỗ Tết Đoan Ngọ',
  'Mua bánh tro, hoa quả',
  'Dọn dẹp nhà cửa',
  'Lên kế hoạch sum họp gia đình',
];

const VU_LAN_CHECKLIST = [
  'Chuẩn bị mâm cỗ Vu Lan',
  'Thăm hỏi ông bà, cha mẹ',
  'Mua hoa và đồ cúng',
  'Lên kế hoạch sum họp gia đình',
];

const TRUNG_THU_CHECKLIST = [
  'Mua bánh Trung Thu',
  'Chuẩn bị đèn lồng cho trẻ em',
  'Lên kế hoạch phá cỗ',
  'Dự trù ngân sách quà tặng',
];

const ONG_TAO_CHECKLIST = [
  'Dọn dẹp bàn thờ Ông Công Ông Táo',
  'Chuẩn bị mâm cỗ cúng',
  'Mua cá chép và đồ cúng',
  'Lên kế hoạch dọn nhà đón Tết',
];

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

function dateKey(year: number, month: number, day: number): string {
  return `${year.toString().padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

function solarHoliday(
  year: number,
  month: number,
  day: number,
  spec: {
    key: string;
    title: string;
    category: EventCategory;
    miloMood: MiloMood;
    defaultChecklist: string[];
  },
): HolidayTemplate {
  return { ...spec, date: dateKey(year, month, day) };
}

/** Fixed solar (Gregorian) holidays for one year. */
export function solarHolidays(year: number): HolidayTemplate[] {
  return [
    solarHoliday(year, 1, 1, {
      key: `tet-duong-${year}`,
      title: `Tết Dương lịch ${year}`,
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: NEW_YEAR_CHECKLIST,
    }),
    solarHoliday(year, 2, 14, {
      key: `valentine-${year}`,
      title: `Valentine ${year}`,
      category: 'ANNIVERSARY',
      miloMood: 'love',
      defaultChecklist: VALENTINE_CHECKLIST,
    }),
    solarHoliday(year, 3, 8, {
      key: `quoc-te-phu-nu-${year}`,
      title: `Quốc tế Phụ nữ ${year}`,
      category: 'ANNIVERSARY',
      miloMood: 'love',
      defaultChecklist: WOMEN_DAY_CHECKLIST,
    }),
    solarHoliday(year, 4, 30, {
      key: `ngay-giai-phong-${year}`,
      title: `Ngày Giải phóng miền Nam ${year}`,
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: REUNIFICATION_CHECKLIST,
    }),
    solarHoliday(year, 5, 1, {
      key: `quoc-te-lao-dong-${year}`,
      title: `Quốc tế Lao động ${year}`,
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: LABOUR_DAY_CHECKLIST,
    }),
    solarHoliday(year, 6, 1, {
      key: `quoc-te-thieu-nhi-${year}`,
      title: `Quốc tế Thiếu nhi ${year}`,
      category: 'HOLIDAY',
      miloMood: 'happy',
      defaultChecklist: CHILDREN_DAY_CHECKLIST,
    }),
    solarHoliday(year, 9, 2, {
      key: `quoc-khanh-${year}`,
      title: `Quốc khánh ${year}`,
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: NATIONAL_DAY_CHECKLIST,
    }),
    solarHoliday(year, 10, 20, {
      key: `phu-nu-viet-nam-${year}`,
      title: `Ngày Phụ nữ Việt Nam ${year}`,
      category: 'ANNIVERSARY',
      miloMood: 'love',
      defaultChecklist: VIETNAM_WOMEN_DAY_CHECKLIST,
    }),
    solarHoliday(year, 10, 31, {
      key: `halloween-${year}`,
      title: `Halloween ${year}`,
      category: 'HOLIDAY',
      miloMood: 'happy',
      defaultChecklist: HALLOWEEN_CHECKLIST,
    }),
    solarHoliday(year, 11, 20, {
      key: `nha-giao-viet-nam-${year}`,
      title: `Ngày Nhà giáo Việt Nam ${year}`,
      category: 'ANNIVERSARY',
      miloMood: 'encouragement',
      defaultChecklist: TEACHERS_DAY_CHECKLIST,
    }),
    solarHoliday(year, 12, 24, {
      key: `noel-${year}`,
      title: `Đêm Giáng sinh (Noel) ${year}`,
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: NOEL_CHECKLIST,
    }),
    solarHoliday(year, 12, 25, {
      key: `giang-sinh-${year}`,
      title: `Giáng sinh ${year}`,
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: CHRISTMAS_DAY_CHECKLIST,
    }),
    solarHoliday(year, 12, 31, {
      key: `giao-thua-duong-lich-${year}`,
      title: `Giao thừa Dương lịch ${year}`,
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: NEW_YEAR_EVE_CHECKLIST,
    }),
  ];
}

function lunarDateLabel(day: number, month: number): string {
  return `${day}/${month} ÂL`;
}

/** Converts one lunar date and builds its Gregorian-year-keyed holiday. */
function fromLunar(
  lunarYear: number,
  lunarDay: number,
  lunarMonth: number,
  spec: (solarYear: number) => Omit<HolidayTemplate, 'date' | 'lunarLabel'>,
): HolidayTemplate | null {
  const solar = lunarToSolar(lunarDay, lunarMonth, lunarYear);
  if (!solar) return null;
  return {
    ...spec(solar.year),
    date: formatSolarDate(solar),
    lunarLabel: lunarDateLabel(lunarDay, lunarMonth),
  };
}

/** Lunar (âm lịch) holidays for one lunar year, converted to Gregorian dates. */
export function lunarHolidays(lunarYear: number): HolidayTemplate[] {
  const holidays: HolidayTemplate[] = [];

  const mung1 = lunarToSolar(1, 1, lunarYear);
  if (mung1) {
    const solarYear = mung1.year;
    const mung1Key = formatSolarDate(mung1);
    const eveKey = addSolarDays(mung1Key, -1);
    const eveParts = parseSolarDate(eveKey);
    const eveLunar = eveParts ? solarToLunar(eveParts.day, eveParts.month, eveParts.year) : null;

    holidays.push({
      key: `tet-am-eve-${solarYear}`,
      title: `Giao thừa Tết Nguyên Đán ${solarYear}`,
      date: eveKey,
      ...(eveLunar ? { lunarLabel: lunarDateLabel(eveLunar.day, eveLunar.month) } : {}),
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: TET_EVE_CHECKLIST,
    });

    holidays.push({
      key: `tet-am-${solarYear}`,
      title: `Tết Nguyên Đán ${solarYear}`,
      date: mung1Key,
      lunarLabel: lunarDateLabel(1, 1),
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: TET_CHECKLIST,
    });

    holidays.push({
      key: `tet-am-2-${solarYear}`,
      title: `Tết Nguyên Đán ${solarYear} (Mùng 2)`,
      date: addSolarDays(mung1Key, 1),
      lunarLabel: lunarDateLabel(2, 1),
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: TET_SECOND_CHECKLIST,
    });

    holidays.push({
      key: `tet-am-3-${solarYear}`,
      title: `Tết Nguyên Đán ${solarYear} (Mùng 3)`,
      date: addSolarDays(mung1Key, 2),
      lunarLabel: lunarDateLabel(3, 1),
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: TET_THIRD_CHECKLIST,
    });
  }

  const candidates: Array<HolidayTemplate | null> = [
    fromLunar(lunarYear, 15, 1, (year) => ({
      key: `ram-thang-gieng-${year}`,
      title: `Rằm tháng Giêng ${year}`,
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist: RAM_CHECKLIST,
    })),
    fromLunar(lunarYear, 10, 3, (year) => ({
      key: `gio-to-hung-vuong-${year}`,
      title: `Giỗ Tổ Hùng Vương ${year}`,
      category: 'HOLIDAY',
      miloMood: 'reminder',
      defaultChecklist: HUNG_KINGS_CHECKLIST,
    })),
    fromLunar(lunarYear, 5, 5, (year) => ({
      key: `tet-doan-ngo-${year}`,
      title: `Tết Đoan Ngọ ${year}`,
      category: 'HOLIDAY',
      miloMood: 'happy',
      defaultChecklist: DOAN_NGO_CHECKLIST,
    })),
    fromLunar(lunarYear, 15, 7, (year) => ({
      key: `vu-lan-${year}`,
      title: `Lễ Vu Lan ${year}`,
      category: 'HOLIDAY',
      miloMood: 'love',
      defaultChecklist: VU_LAN_CHECKLIST,
    })),
    fromLunar(lunarYear, 15, 8, (year) => ({
      key: `trung-thu-${year}`,
      title: `Tết Trung Thu ${year}`,
      category: 'HOLIDAY',
      miloMood: 'happy',
      defaultChecklist: TRUNG_THU_CHECKLIST,
    })),
    fromLunar(lunarYear, 23, 12, (year) => ({
      key: `ong-cong-ong-tao-${year}`,
      title: `Ông Công Ông Táo ${year}`,
      category: 'HOLIDAY',
      miloMood: 'reminder',
      defaultChecklist: ONG_TAO_CHECKLIST,
    })),
  ];
  for (const holiday of candidates) {
    if (holiday) holidays.push(holiday);
  }

  return holidays;
}

function solarYearOf(date: string): number {
  return Number(date.slice(0, 4));
}

/**
 * Returns every Vietnamese holiday in `[fromDate, fromDate + days]`, sorted
 * soonest first and deduplicated by key. Deterministic: no clock, no network.
 */
export function upcomingHolidays(input: UpcomingHolidaysInput): UpcomingHoliday[] {
  const days = Math.max(1, Math.trunc(input.days));
  const fromDate = input.fromDate;
  const toDate = addSolarDays(fromDate, days);
  const fromYear = solarYearOf(fromDate);
  const toYear = solarYearOf(toDate);

  const byKey = new Map<string, HolidayTemplate>();
  const add = (holiday: HolidayTemplate): void => {
    if (holiday.date < fromDate || holiday.date > toDate) return;
    if (!byKey.has(holiday.key)) byKey.set(holiday.key, holiday);
  };

  for (let year = fromYear; year <= toYear; year += 1) {
    for (const holiday of solarHolidays(year)) add(holiday);
  }
  // Lunar year Y starts in Jan/Feb of Gregorian year Y; Ông Công Ông Táo of
  // lunar year Y falls in Jan/Feb Y+1, so start one lunar year early.
  for (let lunarYear = fromYear - 1; lunarYear <= toYear; lunarYear += 1) {
    for (const holiday of lunarHolidays(lunarYear)) add(holiday);
  }

  return [...byKey.values()]
    .sort((a, b) => (a.date === b.date ? a.key.localeCompare(b.key) : a.date.localeCompare(b.date)))
    .map((holiday) => ({
      ...holiday,
      daysUntil: daysBetweenSolarDates(fromDate, holiday.date),
    }));
}

/**
 * Finds a holiday template by key. Every key ends with its Gregorian year, so
 * scanning that year (plus a leap-day margin) is enough and stays O(1).
 */
export function findHolidayByKey(key: string): HolidayTemplate | null {
  const match = /-(\d{4})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  if (!Number.isInteger(year)) return null;
  const all = upcomingHolidays({ fromDate: `${year}-01-01`, days: 366 });
  return all.find((holiday) => holiday.key === key) ?? null;
}

/** Normalizes a title for `isAdded` equivalence checks. */
export function normalizeHolidayTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * True when an existing event title is equivalent to a holiday title. Years are ignored (the
 * caller already matches dates), so "Giáng sinh 2026" equals the catalog's "Lễ Giáng sinh".
 */
export function isEquivalentHolidayTitle(eventTitle: string, holidayTitle: string): boolean {
  const withoutYears = (value: string) =>
    normalizeHolidayTitle(value)
      .replace(/\b\d{4}\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const event = withoutYears(eventTitle);
  const holiday = withoutYears(holidayTitle);
  if (!event || !holiday) return false;
  if (event === holiday) return true;
  return event.includes(holiday) || holiday.includes(event);
}

/** Solar date parts helper kept for callers that already have a date key. */
export function solarDateParts(date: string): SolarDate | null {
  return parseSolarDate(date);
}
