import { describe, expect, it } from 'vitest';
import { lunarToSolar, solarToLunar, formatSolarDate } from './lunar-calendar';
import {
  findHolidayByKey,
  isEquivalentHolidayTitle,
  normalizeHolidayTitle,
  upcomingHolidays,
} from './vn-holidays';

function solar(date: string): { day: number; month: number; year: number } {
  return {
    day: Number(date.slice(8, 10)),
    month: Number(date.slice(5, 7)),
    year: Number(date.slice(0, 4)),
  };
}

function lunarSolar(day: number, month: number, year: number): string | null {
  const result = lunarToSolar(day, month, year);
  return result ? formatSolarDate(result) : null;
}

describe('lunar-calendar (Hồ Ngọc Đức, UTC+7)', () => {
  it('round-trips known Vietnamese lunar dates', () => {
    expect(lunarSolar(1, 1, 2027)).toBe('2027-02-06');
    expect(lunarSolar(10, 3, 2027)).toBe('2027-04-16');
    expect(lunarSolar(15, 8, 2027)).toBe('2027-09-15');

    // Years before a leap month regressed when month 11 was resolved with the wrong arc.
    expect(lunarSolar(1, 1, 2001)).toBe('2001-01-24');
    expect(lunarSolar(1, 1, 2012)).toBe('2012-01-23');
    expect(lunarSolar(1, 1, 2017)).toBe('2017-01-28');
    expect(lunarSolar(1, 1, 2020)).toBe('2020-01-25');
    expect(lunarSolar(1, 1, 2023)).toBe('2023-01-22');
    expect(lunarSolar(1, 1, 2025)).toBe('2025-01-29');
    expect(lunarSolar(1, 1, 2028)).toBe('2028-01-26');
    expect(lunarSolar(10, 3, 2028)).toBe('2028-04-04');
    expect(lunarSolar(1, 1, 2031)).toBe('2031-01-23');

    const parts = solar('2027-02-06');
    expect(solarToLunar(parts.day, parts.month, parts.year)).toMatchObject({
      day: 1,
      month: 1,
      year: 2027,
      leap: false,
    });
  });
});

describe('vn-holidays', () => {
  it('computes the required exact 2026/2027 holiday dates', () => {
    const fromDate = '2026-12-20';
    const holidays = upcomingHolidays({ fromDate, days: 366 });
    const byKey = new Map(holidays.map((holiday) => [holiday.key, holiday]));

    expect(byKey.get('noel-2026')?.date).toBe('2026-12-24');
    expect(byKey.get('tet-duong-2027')?.date).toBe('2027-01-01');
    expect(byKey.get('tet-am-2027')?.date).toBe('2027-02-06');
    expect(byKey.get('valentine-2027')?.date).toBe('2027-02-14');
    expect(byKey.get('gio-to-hung-vuong-2027')?.date).toBe('2027-04-16');
    expect(byKey.get('trung-thu-2027')?.date).toBe('2027-09-15');
  });

  it('sorts soonest first, computes daysUntil and keeps keys unique', () => {
    const holidays = upcomingHolidays({ fromDate: '2026-12-20', days: 90 });
    expect(holidays.length).toBeGreaterThan(0);
    const dates = holidays.map((holiday) => holiday.date);
    expect([...dates].sort()).toEqual(dates);
    const keys = holidays.map((holiday) => holiday.key);
    expect(new Set(keys).size).toBe(keys.length);

    const noel = holidays.find((holiday) => holiday.key === 'noel-2026');
    expect(noel?.daysUntil).toBe(4);
    expect(noel?.title).toBe('Đêm Giáng sinh (Noel) 2026');
    expect(noel?.category).toBe('HOLIDAY');
    expect(noel?.defaultChecklist.length).toBeGreaterThanOrEqual(4);
  });

  it('includes Tết Giao thừa and Mùng 1–3 on consecutive days', () => {
    const holidays = upcomingHolidays({ fromDate: '2027-01-01', days: 60 });
    const eve = holidays.find((holiday) => holiday.key === 'tet-am-eve-2027');
    const mung1 = holidays.find((holiday) => holiday.key === 'tet-am-2027');
    const mung2 = holidays.find((holiday) => holiday.key === 'tet-am-2-2027');
    const mung3 = holidays.find((holiday) => holiday.key === 'tet-am-3-2027');

    expect(eve?.date).toBe('2027-02-05');
    expect(mung1?.date).toBe('2027-02-06');
    expect(mung2?.date).toBe('2027-02-07');
    expect(mung3?.date).toBe('2027-02-08');
    expect(mung1?.lunarLabel).toBe('1/1 ÂL');
  });

  it('finds a holiday outside the short window by key', () => {
    expect(findHolidayByKey('gio-to-hung-vuong-2027')?.date).toBe('2027-04-16');
    expect(findHolidayByKey('trung-thu-2027')?.date).toBe('2027-09-15');
    expect(findHolidayByKey('missing-2027')).toBeNull();
  });

  it('normalizes titles for isAdded equivalence checks', () => {
    expect(normalizeHolidayTitle('Tết Nguyên Đán 2027 (Mùng 1)')).toBe(
      'tet nguyen dan 2027 mung 1',
    );
    expect(isEquivalentHolidayTitle('Tết Nguyên Đán', 'Tết Nguyên Đán 2027')).toBe(true);
    expect(isEquivalentHolidayTitle('Noel 2026', 'Đêm Giáng sinh (Noel) 2026')).toBe(true);
    expect(isEquivalentHolidayTitle('Đi Đà Lạt', 'Tết Trung Thu 2027')).toBe(false);
    // Years are ignored, so catalog names (no year) match planner titles (with the year).
    expect(isEquivalentHolidayTitle('Lễ Giáng sinh', 'Giáng sinh 2026')).toBe(true);
    expect(isEquivalentHolidayTitle('Lễ Tình nhân (Valentine)', 'Valentine 2027')).toBe(true);
    expect(isEquivalentHolidayTitle('2026', 'Giáng sinh 2026')).toBe(false);
  });
});
