import {
  HOLIDAY_CATALOG_MAX_YEAR,
  HOLIDAY_CATALOG_MIN_YEAR,
  type HolidayCalendarBasis,
  type HolidayKind,
  type HolidayLunarDateDto,
} from '@finmate/contracts';
import { addDaysToDateOnly, zonedToUtc } from '../../common/date';
import { parseDateParts } from '../../common/finance';
import { addSolarDays, formatSolarDate, lunarToSolar } from './lunar-calendar';

/**
 * D20 Vietnamese holiday catalog: fixed solar dates plus lunar dates resolved
 * by the deterministic Hồ Ngọc Đức engine (`lunar-calendar.ts`). Pure — no
 * clock, no I/O, no LLM — so a year always yields byte-identical holidays.
 */

/** Identifies the vetted table below; bump when a date, span or entry changes. */
export const HOLIDAY_CATALOG_VERSION = '2026.2';

interface CatalogEntry {
  slug: string;
  name: string;
  description: string;
  kind: HolidayKind;
  isOfficialDayOff: boolean;
  basis: HolidayCalendarBasis;
  month: number;
  day: number;
  /** Inclusive length in days (default 1). */
  spanDays?: number;
  /** Lowercase, diacritic-free phrases the event-draft parser recognizes. */
  aliases: readonly string[];
}

const CATALOG: readonly CatalogEntry[] = [
  {
    slug: 'tet-duong-lich',
    name: 'Tết Dương lịch',
    description: 'Tết Dương lịch (ngày 1 tháng 1)',
    kind: 'PUBLIC_HOLIDAY',
    isOfficialDayOff: true,
    basis: 'SOLAR',
    month: 1,
    day: 1,
    aliases: ['tet duong lich', 'tet duong', 'tet tay', 'nam moi duong lich'],
  },
  {
    slug: 'tet-nguyen-dan',
    name: 'Tết Nguyên Đán',
    // Pinned span: mùng 1–3 tháng Giêng (the official day-off span varies by decree each year).
    description: 'Tết Nguyên Đán (mùng 1 đến mùng 3 tháng Giêng âm lịch)',
    kind: 'PUBLIC_HOLIDAY',
    isOfficialDayOff: true,
    basis: 'LUNAR',
    month: 1,
    day: 1,
    spanDays: 3,
    aliases: ['tet nguyen dan', 'tet am lich', 'tet am', 'tet co truyen', 'tet ta', 'tet'],
  },
  {
    slug: 'ram-thang-gieng',
    name: 'Rằm tháng Giêng',
    description: 'Rằm tháng Giêng – Tết Nguyên Tiêu (ngày 15 tháng 1 âm lịch)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'LUNAR',
    month: 1,
    day: 15,
    aliases: ['ram thang gieng', 'tet nguyen tieu', 'nguyen tieu'],
  },
  {
    slug: 'valentine',
    name: 'Lễ Tình nhân (Valentine)',
    description: 'Lễ Tình nhân (ngày 14 tháng 2)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'SOLAR',
    month: 2,
    day: 14,
    aliases: ['valentine', 'le tinh nhan'],
  },
  {
    slug: 'quoc-te-phu-nu',
    name: 'Ngày Quốc tế Phụ nữ',
    description: 'Ngày Quốc tế Phụ nữ (ngày 8 tháng 3)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'SOLAR',
    month: 3,
    day: 8,
    aliases: ['quoc te phu nu'],
  },
  {
    slug: 'gio-to-hung-vuong',
    name: 'Giỗ Tổ Hùng Vương',
    description: 'Giỗ Tổ Hùng Vương (ngày 10 tháng 3 âm lịch)',
    kind: 'PUBLIC_HOLIDAY',
    isOfficialDayOff: true,
    basis: 'LUNAR',
    month: 3,
    day: 10,
    aliases: ['gio to hung vuong', 'gio to', 'hung vuong'],
  },
  {
    slug: 'giai-phong-mien-nam',
    name: 'Ngày Giải phóng miền Nam',
    description: 'Ngày Giải phóng miền Nam, thống nhất đất nước (ngày 30 tháng 4)',
    kind: 'PUBLIC_HOLIDAY',
    isOfficialDayOff: true,
    basis: 'SOLAR',
    month: 4,
    day: 30,
    aliases: ['giai phong mien nam', 'thong nhat dat nuoc', 'le 30/4', 'le 30 thang 4'],
  },
  {
    slug: 'quoc-te-lao-dong',
    name: 'Ngày Quốc tế Lao động',
    description: 'Ngày Quốc tế Lao động (ngày 1 tháng 5)',
    kind: 'PUBLIC_HOLIDAY',
    isOfficialDayOff: true,
    basis: 'SOLAR',
    month: 5,
    day: 1,
    aliases: ['quoc te lao dong', 'le 1/5', 'le 1 thang 5'],
  },
  {
    slug: 'quoc-te-thieu-nhi',
    name: 'Ngày Quốc tế Thiếu nhi',
    description: 'Ngày Quốc tế Thiếu nhi (ngày 1 tháng 6)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'SOLAR',
    month: 6,
    day: 1,
    aliases: ['quoc te thieu nhi', 'tet thieu nhi'],
  },
  {
    slug: 'tet-doan-ngo',
    name: 'Tết Đoan Ngọ',
    description: 'Tết Đoan Ngọ (ngày 5 tháng 5 âm lịch)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'LUNAR',
    month: 5,
    day: 5,
    aliases: ['tet doan ngo', 'doan ngo', 'tet diet sau bo'],
  },
  {
    slug: 'le-vu-lan',
    name: 'Lễ Vu Lan',
    description: 'Lễ Vu Lan (ngày 15 tháng 7 âm lịch)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'LUNAR',
    month: 7,
    day: 15,
    aliases: ['le vu lan', 'vu lan', 'ram thang bay'],
  },
  {
    slug: 'tet-trung-thu',
    name: 'Tết Trung thu',
    description: 'Tết Trung thu (ngày 15 tháng 8 âm lịch)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'LUNAR',
    month: 8,
    day: 15,
    aliases: ['tet trung thu', 'trung thu'],
  },
  {
    slug: 'quoc-khanh',
    name: 'Quốc khánh',
    description: 'Quốc khánh nước CHXHCN Việt Nam (ngày 2 tháng 9)',
    kind: 'PUBLIC_HOLIDAY',
    isOfficialDayOff: true,
    basis: 'SOLAR',
    month: 9,
    day: 2,
    aliases: ['quoc khanh', 'le 2/9', 'le 2 thang 9'],
  },
  {
    slug: 'phu-nu-viet-nam',
    name: 'Ngày Phụ nữ Việt Nam',
    description: 'Ngày Phụ nữ Việt Nam (ngày 20 tháng 10)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'SOLAR',
    month: 10,
    day: 20,
    aliases: ['phu nu viet nam'],
  },
  {
    slug: 'nha-giao-viet-nam',
    name: 'Ngày Nhà giáo Việt Nam',
    description: 'Ngày Nhà giáo Việt Nam (ngày 20 tháng 11)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'SOLAR',
    month: 11,
    day: 20,
    aliases: ['nha giao viet nam', 'ngay nha giao'],
  },
  {
    slug: 'giang-sinh',
    name: 'Lễ Giáng sinh',
    description: 'Lễ Giáng sinh (ngày 25 tháng 12)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'SOLAR',
    month: 12,
    day: 25,
    aliases: ['le giang sinh', 'giang sinh', 'noel'],
  },
  {
    slug: 'ong-cong-ong-tao',
    name: 'Ông Công Ông Táo',
    description: 'Tết Ông Công Ông Táo (ngày 23 tháng 12 âm lịch)',
    kind: 'TRADITIONAL_OBSERVANCE',
    isOfficialDayOff: false,
    basis: 'LUNAR',
    month: 12,
    day: 23,
    aliases: ['ong cong ong tao', 'ong tao', 'tao quan'],
  },
];

/** One resolved catalog holiday (the API DTO minus the caller-specific fields). */
export interface CatalogHoliday {
  key: string;
  slug: string;
  year: number;
  name: string;
  description: string;
  kind: HolidayKind;
  calendarBasis: HolidayCalendarBasis;
  lunarDate: HolidayLunarDateDto | null;
  /** Local `YYYY-MM-DD`, inclusive. */
  startDate: string;
  endDate: string;
  isOfficialDayOff: boolean;
}

export function isCatalogYear(year: number): boolean {
  return (
    Number.isInteger(year) && year >= HOLIDAY_CATALOG_MIN_YEAR && year <= HOLIDAY_CATALOG_MAX_YEAR
  );
}

/**
 * All-day `[startAt, endAt)` instants for an inclusive local date span: local
 * midnight of `startDate` to local midnight after `endDate` (matches manual
 * all-day events, API §9.4).
 */
export function allDayBounds(
  startDate: string,
  endDate: string,
  timeZone: string,
): { startAt: Date; endAt: Date } {
  const midnight = (dateOnly: string) => zonedToUtc(parseDateParts(dateOnly), timeZone);
  return { startAt: midnight(startDate), endAt: midnight(addDaysToDateOnly(endDate, 1)) };
}

function startDateIn(entry: CatalogEntry, year: number): string | null {
  if (entry.basis === 'SOLAR') return formatSolarDate({ year, month: entry.month, day: entry.day });
  // A lunar date of Gregorian year Y belongs to lunar year Y-1 (late lunar months) or Y.
  for (const lunarYear of [year - 1, year]) {
    const solar = lunarToSolar(entry.day, entry.month, lunarYear);
    if (solar?.year === year) return formatSolarDate(solar);
  }
  return null;
}

function resolve(entry: CatalogEntry, year: number): CatalogHoliday | null {
  const startDate = startDateIn(entry, year);
  if (!startDate) return null;
  return {
    key: `vn-${entry.slug}-${year}`,
    slug: entry.slug,
    year,
    name: entry.name,
    description: entry.description,
    kind: entry.kind,
    calendarBasis: entry.basis,
    lunarDate:
      entry.basis === 'LUNAR' ? { day: entry.day, month: entry.month, isLeapMonth: false } : null,
    startDate,
    endDate: addSolarDays(startDate, (entry.spanDays ?? 1) - 1),
    isOfficialDayOff: entry.isOfficialDayOff,
  };
}

/** Every catalog holiday starting in Gregorian `year`, soonest first; `null` outside 2000–2100. */
export function holidayCatalogForYear(year: number): CatalogHoliday[] | null {
  if (!isCatalogYear(year)) return null;
  return CATALOG.flatMap((entry) => resolve(entry, year) ?? []).sort((a, b) =>
    a.startDate === b.startDate
      ? a.key.localeCompare(b.key)
      : a.startDate.localeCompare(b.startDate),
  );
}

/** Resolves a `vn-<slug>-<year>` key, or `null` when the slug or year is not in the catalog. */
export function findCatalogHoliday(key: string): CatalogHoliday | null {
  const match = /^vn-([a-z0-9]+(?:-[a-z0-9]+)*)-(\d{4})$/.exec(key);
  if (!match) return null;
  const entry = CATALOG.find((candidate) => candidate.slug === match[1]);
  const year = Number(match[2]);
  return entry && isCatalogYear(year) ? resolve(entry, year) : null;
}

/** Resolves one catalog slug for a year (`null` when the year is out of range). */
export function catalogHolidayFor(slug: string, year: number): CatalogHoliday | null {
  const entry = CATALOG.find((candidate) => candidate.slug === slug);
  return entry && isCatalogYear(year) ? resolve(entry, year) : null;
}

/** Aliases longest first, so "tet trung thu" wins over the bare "tet". */
const ALIASES = CATALOG.flatMap((entry) =>
  entry.aliases.map((alias) => ({ alias, slug: entry.slug, name: entry.name })),
).sort((a, b) => b.alias.length - a.alias.length);

export interface CatalogAliasMatch {
  slug: string;
  name: string;
  index: number;
  length: number;
}

/** Finds the longest catalog alias in diacritic-free lowercase text (whole words only). */
export function matchCatalogAlias(folded: string): CatalogAliasMatch | null {
  for (const { alias, slug, name } of ALIASES) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const found = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`).exec(folded);
    if (found) return { slug, name, index: found.index, length: alias.length };
  }
  return null;
}
