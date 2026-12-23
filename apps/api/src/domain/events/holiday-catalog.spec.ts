import { describe, expect, it } from 'vitest';
import {
  allDayBounds,
  findCatalogHoliday,
  HOLIDAY_CATALOG_VERSION,
  holidayCatalogForYear,
  matchCatalogAlias,
} from './holiday-catalog';

describe('holidayCatalogForYear', () => {
  it('resolves the vetted 2027 lunar dates and keeps solar dates fixed', () => {
    const byKey = new Map(holidayCatalogForYear(2027)?.map((holiday) => [holiday.key, holiday]));

    expect(byKey.get('vn-tet-nguyen-dan-2027')).toMatchObject({
      name: 'Tết Nguyên Đán',
      kind: 'PUBLIC_HOLIDAY',
      calendarBasis: 'LUNAR',
      lunarDate: { day: 1, month: 1, isLeapMonth: false },
      startDate: '2027-02-06',
      endDate: '2027-02-08',
      isOfficialDayOff: true,
    });
    expect(byKey.get('vn-gio-to-hung-vuong-2027')).toMatchObject({
      startDate: '2027-04-16',
      endDate: '2027-04-16',
    });
    expect(byKey.get('vn-tet-trung-thu-2027')?.startDate).toBe('2027-09-15');
    expect(byKey.get('vn-tet-duong-lich-2027')).toMatchObject({
      description: 'Tết Dương lịch (ngày 1 tháng 1)',
      calendarBasis: 'SOLAR',
      lunarDate: null,
      startDate: '2027-01-01',
    });
    expect(byKey.get('vn-quoc-khanh-2027')?.startDate).toBe('2027-09-02');
  });

  it('includes every required holiday once, sorted soonest first, with vn-<slug>-<year> keys', () => {
    const holidays = holidayCatalogForYear(2026) ?? [];
    const keys = holidays.map((holiday) => holiday.key);
    for (const slug of [
      'tet-duong-lich',
      'tet-nguyen-dan',
      'gio-to-hung-vuong',
      'giai-phong-mien-nam',
      'quoc-te-lao-dong',
      'quoc-khanh',
      'ram-thang-gieng',
      'tet-doan-ngo',
      'le-vu-lan',
      'tet-trung-thu',
      'ong-cong-ong-tao',
    ]) {
      expect(keys).toContain(`vn-${slug}-2026`);
    }
    expect(new Set(keys).size).toBe(keys.length);
    const dates = holidays.map((holiday) => holiday.startDate);
    expect([...dates].sort()).toEqual(dates);
    // Ông Công Ông Táo of lunar year 2025 falls in late January 2026.
    expect(holidays.find((holiday) => holiday.slug === 'ong-cong-ong-tao')?.startDate).toMatch(
      /^2026-0[12]-/,
    );
  });

  it('is deterministic and rejects years outside 2000–2100', () => {
    expect(holidayCatalogForYear(2027)).toEqual(holidayCatalogForYear(2027));
    expect(holidayCatalogForYear(1999)).toBeNull();
    expect(holidayCatalogForYear(2101)).toBeNull();
    expect(holidayCatalogForYear(2000)?.length).toBeGreaterThan(10);
    expect(holidayCatalogForYear(2100)?.length).toBeGreaterThan(10);
    expect(HOLIDAY_CATALOG_VERSION).toMatch(/^\d{4}\.\d+$/);
  });
});

describe('findCatalogHoliday / matchCatalogAlias', () => {
  it('resolves valid keys and rejects unknown slugs, malformed keys and out-of-range years', () => {
    expect(findCatalogHoliday('vn-tet-nguyen-dan-2027')?.startDate).toBe('2027-02-06');
    expect(findCatalogHoliday('vn-khong-co-2027')).toBeNull();
    expect(findCatalogHoliday('tet-am-2027')).toBeNull();
    expect(findCatalogHoliday('vn-tet-nguyen-dan-2150')).toBeNull();
  });

  it('prefers the longest whole-word alias', () => {
    expect(matchCatalogAlias('them tet trung thu nam nay')?.slug).toBe('tet-trung-thu');
    expect(matchCatalogAlias('them tet duong lich 2027')?.slug).toBe('tet-duong-lich');
    expect(matchCatalogAlias('ve que an tet')?.slug).toBe('tet-nguyen-dan');
    expect(matchCatalogAlias('tetris cuoi tuan')).toBeNull();
  });
});

describe('allDayBounds', () => {
  it('spans local midnight to the local midnight after the inclusive end date', () => {
    const tz = 'Asia/Ho_Chi_Minh';
    const single = allDayBounds('2027-01-01', '2027-01-01', tz);
    expect(single.startAt.toISOString()).toBe('2026-12-31T17:00:00.000Z');
    expect(single.endAt.toISOString()).toBe('2027-01-01T17:00:00.000Z');
    expect(allDayBounds('2027-02-06', '2027-02-08', tz).endAt.toISOString()).toBe(
      '2027-02-08T17:00:00.000Z',
    );
  });
});
