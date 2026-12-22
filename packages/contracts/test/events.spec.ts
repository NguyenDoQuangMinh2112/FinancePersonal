import { describe, expect, it } from 'vitest';
import {
  holidayPlanAiResponseSchema,
  holidayPlanRequestSchema,
  holidayPlanResponseSchema,
  upcomingHolidaysQuerySchema,
} from '../src/events';

describe('upcomingHolidaysQuerySchema', () => {
  it('defaults to 90 days and coerces numeric strings', () => {
    expect(upcomingHolidaysQuerySchema.parse({}).days).toBe(90);
    expect(upcomingHolidaysQuerySchema.parse({ days: '' }).days).toBe(90);
    expect(upcomingHolidaysQuerySchema.parse({ days: '30' }).days).toBe(30);
    expect(upcomingHolidaysQuerySchema.parse({ days: 366 }).days).toBe(366);
  });

  it.each(['0', '367', '-1', 'abc', '1.5'])('rejects invalid days %j', (days) => {
    expect(upcomingHolidaysQuerySchema.safeParse({ days }).success).toBe(false);
  });
});

describe('holidayPlanRequestSchema', () => {
  it('accepts a valid plan request with optional custom note', () => {
    const parsed = holidayPlanRequestSchema.parse({
      holidayKey: ' tet-am-2027 ',
      title: ' Tết Nguyên Đán 2027 ',
      date: '2027-02-06',
      customNote: 'Về quê 3 ngày',
    });
    expect(parsed).toEqual({
      holidayKey: 'tet-am-2027',
      title: 'Tết Nguyên Đán 2027',
      date: '2027-02-06',
      customNote: 'Về quê 3 ngày',
    });
    expect(
      holidayPlanRequestSchema.parse({
        holidayKey: 'noel-2026',
        title: 'Noel 2026',
        date: '2026-12-24',
        customNote: '',
      }).customNote,
    ).toBeUndefined();
  });

  it('rejects an invalid date or empty key/title', () => {
    expect(
      holidayPlanRequestSchema.safeParse({
        holidayKey: 'noel-2026',
        title: 'Noel',
        date: '2026-02-30',
      }).success,
    ).toBe(false);
    expect(
      holidayPlanRequestSchema.safeParse({ holidayKey: ' ', title: 'Noel', date: '2026-12-24' })
        .success,
    ).toBe(false);
    expect(
      holidayPlanRequestSchema.safeParse({ holidayKey: 'noel-2026', title: '', date: '2026-12-24' })
        .success,
    ).toBe(false);
  });
});

describe('holidayPlanAiResponseSchema', () => {
  const valid = {
    suggestedBudget: 2_000_000,
    checklist: ['Mua bánh', 'Trang trí nhà', 'Chuẩn bị quà', 'Lên thực đơn'],
    miloAdvice: 'Bạn nên bắt đầu để dành từ tuần này.',
    miloMood: 'celebration',
  };

  it('accepts 4–6 checklist items and coerces numeric budget strings', () => {
    expect(holidayPlanAiResponseSchema.parse(valid).suggestedBudget).toBe(2_000_000);
    expect(
      holidayPlanAiResponseSchema.parse({ ...valid, suggestedBudget: '1500000.5' })
        .suggestedBudget,
    ).toBe(1_500_000.5);
  });

  it('rejects too few/too many checklist items, bad mood or negative budget', () => {
    expect(
      holidayPlanAiResponseSchema.safeParse({ ...valid, checklist: ['a', 'b', 'c'] }).success,
    ).toBe(false);
    expect(
      holidayPlanAiResponseSchema.safeParse({
        ...valid,
        checklist: ['1', '2', '3', '4', '5', '6', '7'],
      }).success,
    ).toBe(false);
    expect(holidayPlanAiResponseSchema.safeParse({ ...valid, miloMood: 'party' }).success).toBe(
      false,
    );
    expect(
      holidayPlanAiResponseSchema.safeParse({ ...valid, suggestedBudget: -1 }).success,
    ).toBe(false);
  });
});

describe('holidayPlanResponseSchema', () => {
  it('requires canonical money strings and a valid mood', () => {
    const parsed = holidayPlanResponseSchema.parse({
      holidayKey: 'tet-am-2027',
      title: 'Tết Nguyên Đán 2027',
      date: '2027-02-06',
      daysUntil: 46,
      suggestedBudget: '2000000.00',
      weeklySavingTarget: '350000.00',
      checklist: ['Mua bánh', 'Trang trí nhà', 'Chuẩn bị quà', 'Lên thực đơn'],
      miloAdvice: 'Bạn nên bắt đầu để dành từ tuần này.',
      miloMood: 'celebration',
    });
    expect(parsed.weeklySavingTarget).toBe('350000.00');
  });

  it('rejects non-canonical money values', () => {
    const base = {
      holidayKey: 'tet-am-2027',
      title: 'Tết Nguyên Đán 2027',
      date: '2027-02-06',
      daysUntil: 46,
      suggestedBudget: '2000000',
      weeklySavingTarget: '350000.00',
      checklist: ['Mua bánh', 'Trang trí nhà', 'Chuẩn bị quà', 'Lên thực đơn'],
      miloAdvice: 'Bạn nên bắt đầu để dành từ tuần này.',
      miloMood: 'celebration',
    };
    expect(holidayPlanResponseSchema.safeParse(base).success).toBe(false);
    expect(
      holidayPlanResponseSchema.safeParse({ ...base, suggestedBudget: '-1.00' }).success,
    ).toBe(false);
  });
});
