import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventDetailDto } from '@finmate/contracts';
import { setAccessToken } from '@/lib/api-client';
import {
  applyCalendarDiff,
  buildEventCorePayload,
  fetchCalendarEvents,
  fetchHolidayPlan,
  fetchUpcomingHolidays,
  localDateKeyInTimeZone,
  mapEventDetailToCalendarEvent,
  moneyStringToNumber,
  zonedLocalToIso,
} from './calendar-api';
import type { CalendarData, CalendarEvent } from './types';

const TZ = 'Asia/Ho_Chi_Minh';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function eventDto(overrides: Partial<EventDetailDto> = {}): EventDetailDto {
  return {
    id: 'ev-1',
    title: 'Du lịch Đà Lạt',
    description: 'Kỳ nghỉ',
    location: 'Đà Lạt',
    category: 'TRAVEL',
    startAt: '2027-03-20T01:00:00.000Z',
    endAt: '2027-03-20T10:30:00.000Z',
    allDay: false,
    status: 'CONFIRMED',
    reminderMinutesBefore: 1440,
    notes: 'Mang áo ấm',
    holidayKey: null,
    createdAt: '2027-03-01T02:00:00.000Z',
    updatedAt: '2027-03-01T02:00:00.000Z',
    estimatedCost: '500000',
    actualCost: '120000',
    checklist: { done: 1, total: 2 },
    shoppingCount: 1,
    costLines: [
      {
        id: 'line-1',
        title: 'Vé xe',
        category: { id: 'cat-1', name: 'Di chuyển', icon: null, color: null },
        plannedAmount: '500000',
        actualAmount: '120000',
        variance: '380000',
        transaction: null,
        notes: null,
        sortOrder: 0,
      },
    ],
    totals: {
      estimatedCost: '500000',
      actualCost: '120000',
      variance: '380000',
      utilizationPercent: '24',
    },
    scheduleItems: [
      {
        id: 'sch-1',
        title: 'Khởi hành',
        startAt: '2027-03-20T00:00:00.000Z',
        endAt: '2027-03-20T02:00:00.000Z',
        location: 'Bến xe',
        notes: 'Có mặt sớm',
        sortOrder: 0,
      },
    ],
    checklistItems: [
      {
        id: 'chk-1',
        title: 'Đặt vé',
        isDone: true,
        dueDate: '2027-03-18',
        sortOrder: 0,
      },
    ],
    shoppingItems: [],
    attachments: [],
    ...overrides,
  };
}

function calendarEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'ev-a',
    title: 'Sự kiện A',
    category: 'TRAVEL',
    startDate: '2027-03-20',
    endDate: '2027-03-20',
    startTime: '08:00',
    endTime: '10:00',
    allDay: false,
    status: 'PLANNED',
    reminder: 'DAY_1',
    costLines: [],
    checklist: [],
    schedule: [],
    createdAt: '2027-03-01T00:00:00.000Z',
    ...overrides,
  };
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  setAccessToken('token-1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('calendar-api mapping', () => {
  it('converts zoned wall-clock times to UTC instants and back', () => {
    const iso = zonedLocalToIso('2027-03-20', '08:00', TZ);
    expect(iso).toBe('2027-03-20T01:00:00.000Z');
    expect(localDateKeyInTimeZone(iso, TZ)).toBe('2027-03-20');
  });

  it('maps an event detail DTO into the preview calendar model', () => {
    const event = mapEventDetailToCalendarEvent(eventDto(), TZ);

    expect(event).toMatchObject({
      id: 'ev-1',
      title: 'Du lịch Đà Lạt',
      description: 'Kỳ nghỉ',
      location: 'Đà Lạt',
      category: 'TRAVEL',
      startDate: '2027-03-20',
      endDate: '2027-03-20',
      startTime: '08:00',
      endTime: '17:30',
      allDay: false,
      // API CONFIRMED is folded into the preview PLANNED bucket.
      status: 'PLANNED',
      reminder: 'DAY_1',
      notes: 'Mang áo ấm',
    });
    expect(event.costLines).toEqual([
      {
        id: 'line-1',
        title: 'Vé xe',
        category: 'Di chuyển',
        categoryId: 'cat-1',
        plannedAmount: 500000,
        actualAmount: 120000,
      },
    ]);
    expect(event.checklist).toEqual([
      { id: 'chk-1', title: 'Đặt vé', dueDate: '2027-03-18', done: true },
    ]);
    expect(event.schedule).toEqual([
      {
        id: 'sch-1',
        title: 'Khởi hành',
        start: '2027-03-20T07:00',
        end: '2027-03-20T09:00',
        location: 'Bến xe',
        note: 'Có mặt sớm',
      },
    ]);
  });

  it('keeps the linked ledger transaction on a cost line', () => {
    const transaction = {
      id: 'tx-1',
      type: 'EXPENSE',
      amount: '120000.00',
      refundedAmount: '0.00',
      transactionDate: '2027-03-18',
      description: 'Vé xe Phương Trang',
      account: { id: 'acc-1', name: 'Vietcombank' },
    };
    const dto = eventDto();
    const event = mapEventDetailToCalendarEvent(
      { ...dto, costLines: dto.costLines.map((line) => ({ ...line, transaction })) },
      TZ,
    );

    expect(event.costLines[0]?.transaction).toEqual(transaction);
  });

  it('normalizes all-day events to full-day preview times and parses money', () => {
    const event = mapEventDetailToCalendarEvent(
      eventDto({ allDay: true, reminderMinutesBefore: null }),
      TZ,
    );

    expect(event.startTime).toBe('00:00');
    expect(event.endTime).toBe('23:59');
    expect(event.reminder).toBe('NONE');
    expect(moneyStringToNumber('1500000')).toBe(1500000);
    expect(moneyStringToNumber(null)).toBe(0);
  });

  it('shows an exclusive next-midnight all-day end as the previous day', () => {
    // Holiday import / draft confirm: Tết Dương lịch 2027 stored as [01/01 00:00, 02/01 00:00).
    const event = mapEventDetailToCalendarEvent(
      eventDto({
        allDay: true,
        startAt: '2026-12-31T17:00:00.000Z',
        endAt: '2027-01-01T17:00:00.000Z',
      }),
      TZ,
    );

    expect(event.startDate).toBe('2027-01-01');
    expect(event.endDate).toBe('2027-01-01');
  });

  it('builds event payloads with ISO timestamps in the user timezone', () => {
    const payload = buildEventCorePayload(
      calendarEvent({
        allDay: true,
        startDate: '2027-03-20',
        endDate: '2027-03-21',
        status: 'POSTPONED',
        reminder: 'WEEK_1',
      }),
      TZ,
    );

    expect(payload.startAt).toBe('2027-03-19T17:00:00.000Z');
    expect(payload.endAt).toBe('2027-03-21T16:59:00.000Z');
    // The API has no POSTPONED status yet.
    expect(payload.status).toBe('PLANNED');
    expect(payload.reminderMinutesBefore).toBe(10080);
  });

  it('fetches every event in a wide range and loads each detail', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: 'ev-1', title: 'A' }] }))
      .mockResolvedValueOnce(jsonResponse(eventDto()));

    const data = await fetchCalendarEvents(TZ);

    expect(data.events).toHaveLength(1);
    expect(data.events[0]?.id).toBe('ev-1');
    const [listUrl] = fetchMock.mock.calls[0] as [string];
    expect(listUrl).toContain('/api/v1/events?');
    expect(listUrl).toContain('from=2000-01-01T00%3A00%3A00.000Z');
    expect(listUrl).toContain('to=2100-01-01T00%3A00%3A00.000Z');
    const [detailUrl] = fetchMock.mock.calls[1] as [string];
    expect(detailUrl).toBe('/api/v1/events/ev-1');
  });

  it('fetches deterministic upcoming holidays and posts AI holiday plan requests', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              key: 'noel-2026',
              title: 'Đêm Giáng sinh (Noel) 2026',
              date: '2026-12-24',
              daysUntil: 2,
              category: 'HOLIDAY',
              miloMood: 'celebration',
              defaultChecklist: ['a', 'b', 'c', 'd'],
              isAdded: false,
              eventId: null,
            },
          ],
          days: 366,
          fromDate: '2026-12-22',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          holidayKey: 'noel-2026',
          title: 'Đêm Giáng sinh (Noel) 2026',
          date: '2026-12-24',
          daysUntil: 2,
          suggestedBudget: '1000000.00',
          weeklySavingTarget: '500000.00',
          checklist: ['a', 'b', 'c', 'd'],
          miloAdvice: 'Noel sắp đến gần, bạn hãy chuẩn bị quà và tiệc trong khả năng nhé.',
          miloMood: 'celebration',
        }),
      );

    const upcoming = await fetchUpcomingHolidays(366);
    expect(upcoming.days).toBe(366);
    expect(upcoming.data[0]?.key).toBe('noel-2026');
    const [holidayUrl, holidayInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(holidayUrl).toBe('/api/v1/events/upcoming-holidays?days=366');
    expect(holidayInit.method).toBe('GET');

    const request = {
      holidayKey: 'noel-2026',
      title: 'Đêm Giáng sinh (Noel) 2026',
      date: '2026-12-24',
      customNote: 'Tiệc nhỏ ở nhà',
    };
    const plan = await fetchHolidayPlan(request);
    expect(plan.suggestedBudget).toBe('1000000.00');
    const [planUrl, planInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(planUrl).toBe('/api/v1/events/ai-plan-holiday');
    expect(planInit.method).toBe('POST');
    expect(JSON.parse(String(planInit.body))).toEqual(request);
  });
});

describe('applyCalendarDiff', () => {
  interface RecordedCall {
    method: string;
    url: string;
    body?: unknown;
  }

  it('persists deletes, updates, creates and nested children with id mapping', async () => {
    const calls: RecordedCall[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const rawBody = init?.body;
      calls.push({
        method,
        url,
        ...(rawBody ? { body: JSON.parse(String(rawBody)) } : {}),
      });
      if (method === 'DELETE') return new Response(null, { status: 204 });
      if (method === 'POST' && url === '/api/v1/events') {
        return jsonResponse({ id: 'srv-ev', createdAt: '2027-03-05T00:00:00.000Z' }, 201);
      }
      if (method === 'POST' && url === '/api/v1/events/ev-a/expenses') {
        return jsonResponse({ id: 'srv-l2' }, 201);
      }
      if (method === 'POST' && url === '/api/v1/events/srv-ev/expenses') {
        return jsonResponse({ id: 'srv-line' }, 201);
      }
      if (method === 'POST' && url === '/api/v1/events/ev-a/checklist') {
        return jsonResponse({ id: 'srv-c2' }, 201);
      }
      return jsonResponse({});
    });

    const base: CalendarData = {
      events: [
        calendarEvent({
          id: 'ev-a',
          title: 'Sự kiện A',
          costLines: [
            {
              id: 'l1',
              title: 'Line 1',
              plannedAmount: 500000,
              actualAmount: 0,
            },
          ],
          checklist: [{ id: 'c1', title: 'Check 1', done: false }],
          schedule: [
            {
              id: 's1',
              title: 'Go',
              start: '2027-03-20T07:00',
              end: '2027-03-20T08:00',
            },
          ],
        }),
        calendarEvent({ id: 'ev-old', title: 'Sự kiện cũ' }),
      ],
    };

    const next: CalendarData = {
      events: [
        calendarEvent({
          id: 'ev-a',
          title: 'Sự kiện A mới',
          costLines: [
            {
              id: 'l1',
              title: 'Line 1',
              plannedAmount: 700000,
              actualAmount: 0,
            },
            {
              id: 'local-l2',
              title: 'Line 2',
              category: 'Ăn uống',
              categoryId: 'cat-food',
              plannedAmount: 150000,
              actualAmount: 0,
            },
          ],
          checklist: [
            { id: 'c1', title: 'Check 1', done: true },
            { id: 'local-c2', title: 'New check', done: false },
          ],
          schedule: [],
        }),
        calendarEvent({
          id: 'local-ev',
          title: 'Sự kiện mới',
          allDay: true,
          startDate: '2027-04-02',
          endDate: '2027-04-02',
          costLines: [
            {
              id: 'local-line',
              title: 'New event expense',
              plannedAmount: 300000,
              actualAmount: 0,
            },
          ],
        }),
      ],
    };

    const idMap = new Map<string, string>();
    await applyCalendarDiff(base, next, TZ, idMap);

    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'DELETE /api/v1/events/ev-old',
      'PATCH /api/v1/events/ev-a',
      'PATCH /api/v1/event-expenses/l1',
      'POST /api/v1/events/ev-a/expenses',
      'PATCH /api/v1/event-checklist/c1',
      'POST /api/v1/events/ev-a/checklist',
      'DELETE /api/v1/event-schedule/s1',
      'POST /api/v1/events',
      'POST /api/v1/events/srv-ev/expenses',
    ]);

    const byUrl = new Map(calls.map((call) => [`${call.method} ${call.url}`, call.body]));
    expect(byUrl.get('PATCH /api/v1/events/ev-a')).toMatchObject({
      title: 'Sự kiện A mới',
    });
    expect(byUrl.get('PATCH /api/v1/event-expenses/l1')).toEqual({ plannedAmount: '700000' });
    expect(byUrl.get('POST /api/v1/events/ev-a/expenses')).toEqual({
      title: 'Line 2',
      plannedAmount: '150000',
      categoryId: 'cat-food',
    });
    expect(byUrl.get('PATCH /api/v1/event-checklist/c1')).toEqual({
      title: 'Check 1',
      isDone: true,
      dueDate: null,
    });
    expect(byUrl.get('POST /api/v1/events/ev-a/checklist')).toEqual({
      title: 'New check',
      dueDate: null,
    });
    expect(byUrl.get('POST /api/v1/events')).toMatchObject({
      title: 'Sự kiện mới',
      allDay: true,
      startAt: '2027-04-01T17:00:00.000Z',
      endAt: '2027-04-02T16:59:00.000Z',
    });

    expect(idMap.get('local-l2')).toBe('srv-l2');
    expect(idMap.get('local-c2')).toBe('srv-c2');
    expect(idMap.get('local-ev')).toBe('srv-ev');
    expect(idMap.get('local-line')).toBe('srv-line');
  });
});
