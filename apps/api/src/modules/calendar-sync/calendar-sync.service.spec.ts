import { describe, expect, it } from 'vitest';
import {
  AUTO_EVENTS_WINDOW_DAYS,
  autoBirthdayEvents,
  autoHolidayEvents,
  BIRTHDAY_EVENT_TITLE,
} from './calendar-sync.service';

describe('autoHolidayEvents', () => {
  const events = autoHolidayEvents('2026-12-24');
  const byKey = new Map(events.map((event) => [event.key, event]));

  it('keeps catalog holidays from today through the next 365 days, catalog first', () => {
    expect(AUTO_EVENTS_WINDOW_DAYS).toBe(365);
    expect(byKey.get('vn-giang-sinh-2026')).toMatchObject({
      name: 'Lễ Giáng sinh',
      category: 'HOLIDAY',
      startDate: '2026-12-25',
      endDate: '2026-12-25',
    });
    expect(byKey.get('vn-tet-nguyen-dan-2027')).toMatchObject({
      startDate: '2027-02-06',
      endDate: '2027-02-08',
    });
    // Already over, or beyond the window (2027-12-25 is day 366).
    expect(byKey.has('vn-quoc-khanh-2026')).toBe(false);
    expect(byKey.has('vn-giang-sinh-2027')).toBe(false);
  });

  it('adds only the planner occasions the catalog lacks, titled without the year', () => {
    expect(byKey.get('noel-2026')).toMatchObject({
      name: 'Đêm Giáng sinh (Noel)',
      startDate: '2026-12-24',
      description: null,
    });
    expect(byKey.get('noel-2027')?.startDate).toBe('2027-12-24');
    expect(byKey.get('tet-am-eve-2027')).toMatchObject({
      name: 'Giao thừa Tết Nguyên Đán',
      startDate: '2027-02-05',
    });
    expect(byKey.has('giao-thua-duong-lich-2026')).toBe(true);
    expect(byKey.has('halloween-2027')).toBe(true);
    // Covered by catalog entries (same dates, equivalent titles).
    for (const key of ['giang-sinh-2026', 'tet-duong-2027', 'tet-am-2027', 'tet-am-2-2027']) {
      expect(byKey.has(key), key).toBe(false);
    }
    expect(byKey.size).toBe(events.length);
  });
});

describe('autoBirthdayEvents', () => {
  it('adds the next birthday as an all-day BIRTHDAY event keyed by year', () => {
    expect(autoBirthdayEvents('2026-12-24', '1995-03-15')).toEqual([
      {
        key: 'birthday-2027',
        name: BIRTHDAY_EVENT_TITLE,
        description: 'Milo tự thêm từ ngày sinh trong hồ sơ của bạn.',
        category: 'BIRTHDAY',
        startDate: '2027-03-15',
        endDate: '2027-03-15',
      },
    ]);
  });

  it('includes today and the window edge, and moves Feb 29 to Feb 28 in common years', () => {
    expect(autoBirthdayEvents('2026-12-24', '1990-12-24').map((event) => event.key)).toEqual([
      'birthday-2026',
      'birthday-2027',
    ]);
    expect(autoBirthdayEvents('2027-01-10', '2000-02-29').map((event) => event.startDate)).toEqual([
      '2027-02-28',
    ]);
  });
});
