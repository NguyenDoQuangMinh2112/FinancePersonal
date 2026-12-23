import { describe, expect, it } from 'vitest';
import type { AgentEventDraftDto } from '@finmate/contracts';
import { draftToForm, formToPatch, validateDraftForm } from './event-draft-form';

const TZ = 'Asia/Ho_Chi_Minh';

function draft(overrides: Partial<AgentEventDraftDto> = {}): AgentEventDraftDto {
  return {
    id: 'd-1',
    status: 'PENDING',
    text: 'thêm Tết Nguyên Đán 2027',
    provider: 'rules',
    fallbackUsed: false,
    model: null,
    title: 'Tết Nguyên Đán',
    description: null,
    location: null,
    category: 'HOLIDAY',
    // 06/02–08/02/2027 all-day in UTC+7; endAt is the exclusive next midnight.
    startAt: '2027-02-05T17:00:00.000Z',
    endAt: '2027-02-08T17:00:00.000Z',
    allDay: true,
    reminderMinutesBefore: 1440,
    notes: null,
    holidayKey: 'vn-tet-nguyen-dan-2027',
    holiday: null,
    warnings: [],
    needsReview: false,
    createdAt: '2026-12-20T02:00:00.000Z',
    updatedAt: '2026-12-20T02:00:00.000Z',
    expiresAt: '2026-12-21T02:00:00.000Z',
    confirmedAt: null,
    discardedAt: null,
    createdEventId: null,
    ...overrides,
  };
}

describe('event draft form', () => {
  it('maps an all-day draft to inclusive local dates and a timed draft to local times', () => {
    expect(draftToForm(draft(), TZ)).toMatchObject({
      allDay: true,
      startDate: '2027-02-06',
      endDate: '2027-02-08',
      startTime: '',
      reminder: '1440',
    });
    expect(
      draftToForm(
        draft({
          allDay: false,
          startAt: '2026-12-20T02:00:00.000Z',
          endAt: '2026-12-20T03:30:00.000Z',
          reminderMinutesBefore: null,
        }),
        TZ,
      ),
    ).toMatchObject({
      startDate: '2026-12-20',
      startTime: '09:00',
      endDate: '2026-12-20',
      endTime: '10:30',
      reminder: '',
    });
  });

  it('sends only changed fields and rebuilds the UTC range when dates change', () => {
    const initial = draftToForm(draft(), TZ);
    expect(formToPatch(initial, initial, TZ)).toEqual({});
    expect(formToPatch(initial, { ...initial, title: ' Tết nhà mình ', reminder: '' }, TZ)).toEqual(
      { title: 'Tết nhà mình', reminderMinutesBefore: null },
    );
    expect(formToPatch(initial, { ...initial, endDate: '2027-02-06' }, TZ)).toEqual({
      allDay: true,
      startAt: '2027-02-05T17:00:00.000Z',
      endAt: '2027-02-06T17:00:00.000Z',
    });
  });

  it('flags missing dates and an end before the start', () => {
    const unresolved = draftToForm(draft({ startAt: null, endAt: null, title: '' }), TZ);
    expect(validateDraftForm(unresolved, TZ)).toEqual({
      title: 'Nhập tiêu đề sự kiện',
      startDate: 'Chọn ngày bắt đầu',
      endDate: 'Chọn ngày kết thúc',
    });
    const timed = {
      ...unresolved,
      title: 'Họp nhóm',
      allDay: false,
      startDate: '2026-12-20',
      endDate: '2026-12-20',
      startTime: '10:00',
      endTime: '09:00',
    };
    expect(validateDraftForm(timed, TZ)).toEqual({
      endDate: 'Thời gian kết thúc phải sau thời gian bắt đầu',
    });
  });
});
