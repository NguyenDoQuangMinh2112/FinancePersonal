import { describe, expect, it } from 'vitest';
import {
  draftInstants,
  draftNeedsReview,
  parseEventDraftText,
  recomputeDraftWarnings,
} from './event-draft-parser';

// Tuesday 22/12/2026 in the user's timezone.
const TODAY = '2026-12-22';

describe('parseEventDraftText', () => {
  it('parses a birthday with a dd/mm date and a one-week reminder', () => {
    expect(parseEventDraftText('nhắc sinh nhật mẹ 12/3 trước 1 tuần', TODAY)).toEqual({
      title: 'Sinh nhật mẹ',
      category: 'BIRTHDAY',
      allDay: true,
      startDate: '2027-03-12',
      endDate: '2027-03-12',
      startTime: null,
      reminderMinutesBefore: 10080,
      holiday: null,
      description: null,
      warnings: ['DURATION_ASSUMED'],
    });
  });

  it('resolves a named holiday and year from the catalog, never from the text', () => {
    const draft = parseEventDraftText('thêm Tết Nguyên Đán 2027, nhắc trước 1 tuần', TODAY);
    expect(draft).toMatchObject({
      title: 'Tết Nguyên Đán',
      category: 'HOLIDAY',
      allDay: true,
      startDate: '2027-02-06',
      endDate: '2027-02-08',
      reminderMinutesBefore: 10080,
      description: 'Tết Nguyên Đán (mùng 1 đến mùng 3 tháng Giêng âm lịch)',
      warnings: [],
    });
    expect(draft.holiday?.key).toBe('vn-tet-nguyen-dan-2027');
  });

  it('infers the next occurrence when no year is given and defaults the reminder to 1 day', () => {
    const draft = parseEventDraftText('thêm Trung thu', TODAY);
    expect(draft).toMatchObject({
      startDate: '2027-09-15',
      reminderMinutesBefore: 1440,
      warnings: ['REMINDER_DEFAULTED', 'YEAR_INFERRED'],
    });
  });

  it('leaves dates empty instead of guessing', () => {
    expect(parseEventDraftText('thêm Tết 2150', TODAY)).toMatchObject({
      title: 'Tết Nguyên Đán',
      startDate: null,
      holiday: null,
      warnings: ['REMINDER_DEFAULTED', 'HOLIDAY_DATE_UNRESOLVED'],
    });
    expect(parseEventDraftText('đi khám răng', TODAY)).toMatchObject({
      title: 'Đi khám răng',
      category: 'APPOINTMENT',
      startDate: null,
      warnings: ['REMINDER_DEFAULTED', 'DATE_UNRESOLVED'],
    });
    // "Mai" is a name here, not "tomorrow".
    expect(parseEventDraftText('sinh nhật Mai', TODAY)).toMatchObject({
      title: 'Sinh nhật Mai',
      startDate: null,
      warnings: ['REMINDER_DEFAULTED', 'DATE_UNRESOLVED'],
    });
  });

  it('parses timed events, weekdays and relative days', () => {
    expect(parseEventDraftText('họp với khách hàng lúc 9h sáng mai', TODAY)).toMatchObject({
      title: 'Họp với khách hàng',
      category: 'APPOINTMENT',
      allDay: false,
      startDate: '2026-12-23',
      startTime: { hour: 9, minute: 0 },
      warnings: ['REMINDER_DEFAULTED', 'DURATION_ASSUMED'],
    });
    expect(parseEventDraftText('xem phim 7 giờ tối nay', TODAY)).toMatchObject({
      title: 'Xem phim',
      startDate: TODAY,
      startTime: { hour: 19, minute: 0 },
    });
    expect(parseEventDraftText('đi Đà Lạt thứ 7 tuần sau', TODAY)).toMatchObject({
      title: 'Đi Đà Lạt',
      startDate: '2027-01-02',
      allDay: true,
    });
    expect(parseEventDraftText('đóng tiền nhà ngày mai', TODAY)).toMatchObject({
      category: 'DEADLINE',
      startDate: '2026-12-23',
    });
  });

  it('maps non-standard reminder offsets to the default with a warning', () => {
    expect(parseEventDraftText('nhắc đóng tiền nhà 5/1 trước 2 ngày', TODAY)).toMatchObject({
      title: 'Đóng tiền nhà',
      startDate: '2027-01-05',
      reminderMinutesBefore: 1440,
      warnings: ['REMINDER_DEFAULTED', 'DURATION_ASSUMED'],
    });
  });

  it('reads hour and day ranges as ranges, not as day/month dates', () => {
    expect(parseEventDraftText('họp 9-10h ngày mai', TODAY)).toMatchObject({
      title: 'Họp',
      startDate: '2026-12-23',
      startTime: { hour: 9, minute: 0 },
    });
    expect(parseEventDraftText('họp từ 9-11h sáng mai', TODAY)).toMatchObject({
      startDate: '2026-12-23',
      startTime: { hour: 9, minute: 0 },
    });
    expect(parseEventDraftText('đi du lịch Đà Lạt 2-3 ngày tuần sau', TODAY)).toMatchObject({
      startDate: '2026-12-29',
    });
  });

  it("keeps the user's own event when a holiday is only mentioned", () => {
    expect(parseEventDraftText('tiệc Giáng sinh công ty 23/12 lúc 18h', TODAY)).toMatchObject({
      title: 'Tiệc Giáng sinh công ty',
      holiday: null,
      startDate: '2026-12-23',
      startTime: { hour: 18, minute: 0 },
    });
    expect(parseEventDraftText('mua bánh trung thu 10/9', TODAY)).toMatchObject({
      holiday: null,
      startDate: '2027-09-10',
    });
    expect(parseEventDraftText('thêm lễ Quốc khánh 2027', TODAY)).toMatchObject({
      category: 'HOLIDAY',
      startDate: '2027-09-02',
    });
  });

  it('honours a stated year and never swaps an out-of-range one for next year', () => {
    expect(parseEventDraftText('sinh nhật mẹ 12/3 năm 2028', TODAY).startDate).toBe('2028-03-12');
    expect(parseEventDraftText('Tết 2299', TODAY)).toMatchObject({
      startDate: null,
      warnings: ['REMINDER_DEFAULTED', 'HOLIDAY_DATE_UNRESOLVED'],
    });
  });
});

describe('draftNeedsReview', () => {
  it('flags drafts missing a title or time, or with low confidence', () => {
    const at = new Date('2027-03-11T17:00:00.000Z');
    expect(draftNeedsReview({ title: 'A', startAt: at, endAt: at, warnings: [] })).toBe(false);
    expect(draftNeedsReview({ title: ' ', startAt: at, endAt: at, warnings: [] })).toBe(true);
    expect(draftNeedsReview({ title: 'A', startAt: null, endAt: null, warnings: [] })).toBe(true);
    expect(
      draftNeedsReview({ title: 'A', startAt: at, endAt: at, warnings: ['LOW_CONFIDENCE'] }),
    ).toBe(true);
  });
});

describe('draftInstants', () => {
  const tz = 'Asia/Ho_Chi_Minh';

  it('uses local midnights for all-day drafts and a one-hour slot for timed ones', () => {
    const allDay = draftInstants(parseEventDraftText('thêm Tết Dương lịch 2027', TODAY), tz);
    expect(allDay.startAt?.toISOString()).toBe('2026-12-31T17:00:00.000Z');
    expect(allDay.endAt?.toISOString()).toBe('2027-01-01T17:00:00.000Z');

    const timed = draftInstants(parseEventDraftText('họp lúc 9h sáng mai', TODAY), tz);
    expect(timed.startAt?.toISOString()).toBe('2026-12-23T02:00:00.000Z');
    expect(timed.endAt?.toISOString()).toBe('2026-12-23T03:00:00.000Z');
  });

  it('never invents instants for an unresolved date', () => {
    expect(draftInstants(parseEventDraftText('đi khám răng', TODAY), tz)).toEqual({
      startAt: null,
      endAt: null,
    });
  });
});

describe('recomputeDraftWarnings', () => {
  const at = new Date('2027-01-05T02:00:00.000Z');

  it('clears the warnings resolved by an edit and keeps the rest', () => {
    expect(
      recomputeDraftWarnings(
        ['DATE_UNRESOLVED', 'REMINDER_DEFAULTED'],
        { startAt: at.toISOString(), endAt: at.toISOString() },
        at,
        at,
      ),
    ).toEqual(['REMINDER_DEFAULTED']);
    expect(
      recomputeDraftWarnings(['DURATION_ASSUMED', 'TRUNCATED'], { title: 'Họp' }, at, at),
    ).toEqual(['DURATION_ASSUMED']);
  });

  it('re-adds DATE_UNRESOLVED when a time is cleared', () => {
    expect(recomputeDraftWarnings(['DURATION_ASSUMED'], { endAt: null }, at, null)).toEqual([
      'DATE_UNRESOLVED',
    ]);
    expect(
      recomputeDraftWarnings(['HOLIDAY_DATE_UNRESOLVED'], { title: 'Tết' }, null, null),
    ).toEqual(['HOLIDAY_DATE_UNRESOLVED']);
  });
});
