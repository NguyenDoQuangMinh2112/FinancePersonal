import { describe, expect, it, vi } from 'vitest';
import { createProposeEventTool } from './propose-event';
import type { ToolContext } from './types';

const CTX: ToolContext = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-23',
  now: new Date('2026-12-23T03:00:00.000Z'),
};

function makeEvents(data: unknown[] = []) {
  return { list: vi.fn(async () => ({ data })) };
}

describe('propose_event (L2)', () => {
  it('proposes a new event when the calendar has no matching one', async () => {
    const events = makeEvents([]);
    const tool = createProposeEventTool({ events } as never);
    const result = await tool.execute(
      { title: 'Sinh nhật người yêu', date: '2027-06-18', category: 'BIRTHDAY' },
      CTX,
    );

    expect(events.list).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ from: expect.any(String), to: expect.any(String) }),
    );
    expect(result.proposal).toEqual({
      actionType: 'create_event',
      summaryVi: 'Thêm sự kiện “Sinh nhật người yêu” vào ngày 18/06/2027',
      payload: {
        title: 'Sinh nhật người yêu',
        date: '2027-06-18',
        category: 'BIRTHDAY',
        estimatedCost: '0.00',
      },
    });
    expect(result.fallbackText).toContain('chưa thấy Sinh nhật người yêu (18/06/2027)');
    expect(result.suggestedMood).toBe('love');
  });

  it('reports the existing event and creates no proposal when a same-day similar event exists', async () => {
    const events = makeEvents([
      {
        id: 'evt-1',
        title: 'Sinh nhật người yêu',
        category: 'BIRTHDAY',
        status: 'PLANNED',
        startAt: '2027-06-17T17:00:00.000Z', // 18/06 00:00 Asia/Ho_Chi_Minh
        allDay: true,
      },
    ]);
    const tool = createProposeEventTool({ events } as never);
    const result = await tool.execute(
      { title: 'Sinh nhật người yêu', date: '2027-06-18', category: 'BIRTHDAY' },
      CTX,
    );

    expect(result.proposal).toBeUndefined();
    expect(result.fallbackText).toContain('đã có “Sinh nhật người yêu”');
    expect(JSON.parse(result.content)).toMatchObject({ status: 'ALREADY_EXISTS' });
  });

  it('does not treat a different-day or differently-named event as a duplicate', async () => {
    const events = makeEvents([
      {
        id: 'evt-1',
        title: 'Sinh nhật người yêu',
        category: 'BIRTHDAY',
        status: 'PLANNED',
        startAt: '2027-06-19T17:00:00.000Z', // 20/06 local
        allDay: true,
      },
    ]);
    const tool = createProposeEventTool({ events } as never);
    const result = await tool.execute(
      { title: 'Sinh nhật người yêu', date: '2027-06-18', category: 'BIRTHDAY' },
      CTX,
    );
    expect(result.proposal?.actionType).toBe('create_event');
  });
});
