import type { AgentEventDraft } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventDraftsService } from './event-drafts.service';

const USER_ID = 'user-1';
const DRAFT_ID = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-22T03:00:00.000Z');

function draftRow(overrides: Partial<AgentEventDraft> = {}): AgentEventDraft {
  return {
    id: DRAFT_ID,
    userId: USER_ID,
    text: 'thêm Tết Dương lịch 2027',
    status: 'PENDING',
    provider: 'rules',
    fallbackUsed: false,
    model: null,
    title: 'Tết Dương lịch',
    description: 'Tết Dương lịch (ngày 1 tháng 1)',
    location: null,
    category: 'HOLIDAY',
    startAt: new Date('2026-12-31T17:00:00.000Z'),
    endAt: new Date('2027-01-01T17:00:00.000Z'),
    allDay: true,
    reminderMinutesBefore: 1440,
    notes: null,
    holidayKey: 'vn-tet-duong-lich-2027',
    warnings: [],
    needsReview: false,
    createdAt: NOW,
    updatedAt: NOW,
    expiresAt: new Date(NOW.getTime() + 24 * 3_600_000),
    confirmedAt: null,
    discardedAt: null,
    createdEventId: null,
    ...overrides,
  };
}

function makeService(row: AgentEventDraft | null = draftRow()) {
  const tx = {
    agentEventDraft: {
      updateMany: vi.fn(async () => ({ count: 1 })),
      findFirstOrThrow: vi.fn(async () => row),
      update: vi.fn(async () => row),
    },
    event: {
      findFirst: vi.fn(async (): Promise<{ id: string } | null> => null),
      create: vi.fn(async () => ({})),
    },
  };
  const prisma = {
    agentEventDraft: {
      // Mirrors the `{ id, userId }` ownership filter: another user's draft is invisible.
      findFirst: vi.fn(async (args: { where: { id: string; userId: string } }) =>
        row && args.where.id === row.id && args.where.userId === row.userId ? row : null,
      ),
      create: vi.fn(async (args: { data: Partial<AgentEventDraft> }) =>
        draftRow({ ...args.data, location: null, notes: null }),
      ),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    event: { findFirst: vi.fn(async () => null) },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const activity = { log: vi.fn(async () => undefined) };
  const transactions = { requireUserTimezone: vi.fn(async () => 'Asia/Ho_Chi_Minh') };
  const events = { get: vi.fn(async (_userId: string, id: string) => ({ id })) };
  const config = { get: vi.fn(() => 24) };
  const service = new EventDraftsService(
    prisma as never,
    activity as never,
    transactions as never,
    events as never,
    config as never,
  );
  return { service, prisma, tx, activity, events };
}

describe('EventDraftsService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates a PENDING holiday draft from the catalog with a 24h TTL and no event', async () => {
    const { service, prisma } = makeService();

    const draft = await service.create(USER_ID, {
      text: 'thêm Tết Dương lịch 2027, nhắc trước 1 tuần',
    });

    expect(draft).toMatchObject({
      status: 'PENDING',
      provider: 'rules',
      fallbackUsed: false,
      model: null,
      title: 'Tết Dương lịch',
      category: 'HOLIDAY',
      startAt: '2026-12-31T17:00:00.000Z',
      endAt: '2027-01-01T17:00:00.000Z',
      allDay: true,
      reminderMinutesBefore: 10080,
      holidayKey: 'vn-tet-duong-lich-2027',
      holiday: { key: 'vn-tet-duong-lich-2027', startDate: '2027-01-01', endDate: '2027-01-01' },
      warnings: [],
      needsReview: false,
      expiresAt: '2026-12-23T03:00:00.000Z',
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("hides another user's draft behind 404", async () => {
    const { service } = makeService();
    await expect(service.get('user-2', DRAFT_ID)).rejects.toMatchObject({ status: 404 });
    await expect(service.confirm('user-2', DRAFT_ID)).rejects.toMatchObject({ status: 404 });
    await expect(service.discard('user-2', DRAFT_ID)).rejects.toMatchObject({ status: 404 });
  });

  it('confirms atomically: claim, one PLANNED event with the holidayKey, activity', async () => {
    const { service, tx, activity, events } = makeService();

    await service.confirm(USER_ID, DRAFT_ID);

    expect(tx.agentEventDraft.updateMany).toHaveBeenCalledWith({
      where: { id: DRAFT_ID, userId: USER_ID, status: 'PENDING', expiresAt: { gt: NOW } },
      data: { status: 'CONFIRMED', confirmedAt: NOW },
    });
    expect(tx.event.create).toHaveBeenCalledTimes(1);
    expect(tx.event.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: USER_ID,
        title: 'Tết Dương lịch',
        category: 'HOLIDAY',
        status: 'PLANNED',
        allDay: true,
        holidayKey: 'vn-tet-duong-lich-2027',
        startAt: new Date('2026-12-31T17:00:00.000Z'),
      }),
    });
    const eventId = events.get.mock.calls[0]?.[1];
    expect(tx.agentEventDraft.update).toHaveBeenCalledWith({
      where: { id: DRAFT_ID },
      data: { createdEventId: eventId },
    });
    expect(activity.log).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: 'assistant.event_draft.confirmed',
        metadata: { draftId: DRAFT_ID, eventId },
      }),
    );
  });

  it('returns 409 when a concurrent confirm already claimed the draft', async () => {
    const { service, tx } = makeService();
    tx.agentEventDraft.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(service.confirm(USER_ID, DRAFT_ID)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_DRAFT_NOT_PENDING',
    });
    expect(tx.event.create).not.toHaveBeenCalled();
  });

  it('persists EXPIRED for an overdue PENDING draft and returns 409', async () => {
    const { service, prisma } = makeService(draftRow({ expiresAt: new Date(NOW.getTime() - 1) }));

    await expect(service.confirm(USER_ID, DRAFT_ID)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_DRAFT_NOT_PENDING',
    });
    expect(prisma.agentEventDraft.updateMany).toHaveBeenCalledWith({
      where: { id: DRAFT_ID, userId: USER_ID, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an unresolved draft with 422 EVENT_DRAFT_INVALID and creates nothing', async () => {
    const { service, tx } = makeService(
      draftRow({ title: '', startAt: null, endAt: null, holidayKey: null, category: 'OTHER' }),
    );

    await expect(service.confirm(USER_ID, DRAFT_ID)).rejects.toMatchObject({
      status: 422,
      code: 'EVENT_DRAFT_INVALID',
      details: {
        issues: expect.arrayContaining([
          expect.objectContaining({ path: 'title' }),
          expect.objectContaining({ path: 'startAt' }),
        ]),
      },
    });
    expect(tx.event.create).not.toHaveBeenCalled();
  });

  it('returns 409 HOLIDAY_ALREADY_ADDED when the holiday is already an active event', async () => {
    const { service, tx } = makeService();
    tx.event.findFirst.mockResolvedValueOnce({ id: 'evt-existing' });

    await expect(service.confirm(USER_ID, DRAFT_ID)).rejects.toMatchObject({
      status: 409,
      code: 'HOLIDAY_ALREADY_ADDED',
      details: { holidayKey: 'vn-tet-duong-lich-2027', eventId: 'evt-existing' },
    });
    expect(tx.event.create).not.toHaveBeenCalled();
  });

  it('discards idempotently and refuses confirmed drafts', async () => {
    const discarded = makeService(draftRow({ status: 'DISCARDED' }));
    await expect(discarded.service.discard(USER_ID, DRAFT_ID)).resolves.toBeUndefined();
    expect(discarded.prisma.$transaction).not.toHaveBeenCalled();

    const confirmed = makeService(draftRow({ status: 'CONFIRMED' }));
    await expect(confirmed.service.discard(USER_ID, DRAFT_ID)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_DRAFT_NOT_PENDING',
    });

    const pending = makeService();
    await pending.service.discard(USER_ID, DRAFT_ID);
    expect(pending.tx.agentEventDraft.updateMany).toHaveBeenCalledWith({
      where: { id: DRAFT_ID, userId: USER_ID, status: { in: ['PENDING', 'EXPIRED'] } },
      data: { status: 'DISCARDED', discardedAt: NOW },
    });
    expect(pending.activity.log).toHaveBeenCalledWith(
      pending.tx,
      expect.objectContaining({ action: 'assistant.event_draft.discarded' }),
    );
  });

  it('PATCH checks endAt > startAt and recomputes warnings/needsReview', async () => {
    const unresolved = draftRow({
      title: 'Khám răng',
      category: 'APPOINTMENT',
      startAt: null,
      endAt: null,
      allDay: true,
      holidayKey: null,
      warnings: ['DATE_UNRESOLVED'],
      needsReview: true,
    });
    const { service, prisma } = makeService(unresolved);

    await expect(
      service.update(USER_ID, DRAFT_ID, {
        startAt: '2027-01-05T03:00:00.000Z',
        endAt: '2027-01-05T02:00:00.000Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });

    await service.update(USER_ID, DRAFT_ID, {
      startAt: '2027-01-05T02:00:00.000Z',
      endAt: '2027-01-05T03:00:00.000Z',
      allDay: false,
    });
    expect(prisma.agentEventDraft.updateMany).toHaveBeenCalledWith({
      where: { id: DRAFT_ID, userId: USER_ID, status: 'PENDING', expiresAt: { gt: NOW } },
      data: expect.objectContaining({
        startAt: new Date('2027-01-05T02:00:00.000Z'),
        endAt: new Date('2027-01-05T03:00:00.000Z'),
        allDay: false,
        warnings: [],
        needsReview: false,
      }),
    });
  });
});
