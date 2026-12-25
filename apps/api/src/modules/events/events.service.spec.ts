import { describe, expect, it, vi } from 'vitest';
import { EventsService } from './events.service';

const USER_ID = 'user-1';

const row = {
  id: 'event-1',
  userId: USER_ID,
  title: 'Sinh nhật',
  description: null,
  location: null,
  category: 'OTHER',
  startAt: new Date('2026-12-20T00:00:00.000Z'),
  endAt: new Date('2026-12-21T00:00:00.000Z'),
  allDay: true,
  status: 'PLANNED',
  reminderMinutesBefore: null,
  notes: null,
  holidayKey: null,
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  expenses: [],
  checklistItems: [],
  scheduleItems: [],
  shoppingItems: [],
};

const input = {
  title: 'Sinh nhật',
  category: 'OTHER' as const,
  startAt: '2026-12-20T00:00:00.000Z',
  endAt: '2026-12-21T00:00:00.000Z',
  allDay: true,
  status: 'PLANNED' as const,
  estimatedBudget: '50000',
};

function makeHarness() {
  const tx = {
    event: {
      create: vi.fn(async () => row),
      findFirst: vi.fn(async () => row),
    },
    eventExpense: { createMany: vi.fn(async () => ({ count: 1 })) },
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
  };
  const transactions = { requireActiveCategory: vi.fn(async () => undefined) };
  const activity = {
    log: vi.fn(async (_client: unknown, _input: unknown) => undefined),
  };
  const service = new EventsService(
    prisma as never,
    transactions as never,
    {} as never,
    activity as never,
  );
  return { service, prisma, tx, activity };
}

describe('EventsService.create transaction participation', () => {
  it('uses a caller-provided tx and reads the detail through that same tx', async () => {
    const harness = makeHarness();

    const result = await harness.service.create(USER_ID, input, harness.tx as never);

    expect(result.id).toBe('event-1');
    expect(result.title).toBe('Sinh nhật');
    expect(harness.prisma.$transaction).not.toHaveBeenCalled();
    const [created] = harness.tx.event.create.mock.calls[0] as unknown as [
      { data: { id: string } },
    ];
    expect(created.data).toMatchObject({
      userId: USER_ID,
      title: 'Sinh nhật',
      status: 'PLANNED',
    });
    expect(harness.tx.eventExpense.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          userId: USER_ID,
          eventId: created.data.id,
          title: 'General',
          plannedAmount: '50000',
        }),
      ],
    });
    expect(harness.activity.log).toHaveBeenCalledWith(
      harness.tx,
      expect.objectContaining({ action: 'event.created', entityId: created.data.id }),
    );
    expect(harness.tx.event.findFirst).toHaveBeenCalledWith({
      where: { id: created.data.id, userId: USER_ID, deletedAt: null },
      include: expect.any(Object),
    });
  });

  it('opens and owns its own transaction when no tx is passed', async () => {
    const harness = makeHarness();

    await harness.service.create(USER_ID, input);

    expect(harness.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(harness.tx.event.create).toHaveBeenCalledTimes(1);
    expect(harness.tx.event.findFirst).toHaveBeenCalledTimes(1);
  });
});
