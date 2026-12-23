import { Prisma } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOLIDAY_CATALOG_VERSION } from '../../domain/events/holiday-catalog';
import { HolidayCatalogService } from './holiday-catalog.service';

const USER_ID = 'user-1';

type ExistingEvent = {
  id: string;
  holidayKey: string | null;
  title?: string;
  startAt?: Date;
  endAt?: Date;
};

function makeService(existing: ExistingEvent[] = []) {
  // The date window is left to Prisma; the service re-checks keys, titles and dates itself.
  const findMany = vi.fn(async () =>
    existing.map((event) => ({
      title: '',
      startAt: new Date(0),
      endAt: new Date(0),
      ...event,
    })),
  );
  const tx = {
    event: {
      findMany,
      createMany: vi.fn(async (args: { data: unknown[] }) => ({ count: args.data.length })),
    },
  };
  const prisma = {
    event: { findMany },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const activity = { log: vi.fn(async () => undefined) };
  const transactions = { requireUserTimezone: vi.fn(async () => 'Asia/Ho_Chi_Minh') };
  const events = {
    summariesByIds: vi.fn(async (_userId: string, ids: string[]) => ids.map((id) => ({ id }))),
  };
  const service = new HolidayCatalogService(
    prisma as never,
    activity as never,
    transactions as never,
    events as never,
  );
  return { service, prisma, tx, activity };
}

describe('HolidayCatalogService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists the caller's current year with alreadyAdded from active events", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T03:00:00.000Z'));
    const { service } = makeService([{ id: 'evt-1', holidayKey: 'vn-quoc-khanh-2026' }]);

    const result = await service.list(USER_ID, {});

    expect(result.year).toBe(2026);
    expect(result.catalogVersion).toBe(HOLIDAY_CATALOG_VERSION);
    expect(result.data.find((holiday) => holiday.key === 'vn-quoc-khanh-2026')).toMatchObject({
      alreadyAdded: true,
      eventId: 'evt-1',
      allDay: true,
    });
    expect(result.data.filter((holiday) => holiday.alreadyAdded)).toHaveLength(1);
  });

  it('treats an equivalent keyless event on the holiday as already added', async () => {
    const { service, tx } = makeService([
      {
        id: 'evt-planner',
        holidayKey: null,
        title: 'Quốc khánh 2027',
        startAt: new Date('2027-09-01T17:00:00.000Z'),
        endAt: new Date('2027-09-02T17:00:00.000Z'),
      },
      {
        id: 'evt-other',
        holidayKey: null,
        title: 'Đi chợ',
        startAt: new Date('2027-01-31T17:00:00.000Z'),
        endAt: new Date('2027-02-01T17:00:00.000Z'),
      },
    ]);

    const list = await service.list(USER_ID, { year: 2027 });
    expect(list.data.find((holiday) => holiday.key === 'vn-quoc-khanh-2027')).toMatchObject({
      alreadyAdded: true,
      eventId: 'evt-planner',
    });
    expect(list.data.filter((holiday) => holiday.alreadyAdded)).toHaveLength(1);

    const result = await service.import(USER_ID, { year: 2027, all: true });
    expect(result.skipped).toEqual([
      { key: 'vn-quoc-khanh-2027', reason: 'ALREADY_ADDED', eventId: 'evt-planner' },
    ]);
    const created = tx.event.createMany.mock.calls[0]?.[0].data as Array<{ holidayKey: string }>;
    expect(created.map((row) => row.holidayKey)).not.toContain('vn-quoc-khanh-2027');
  });

  it('rejects years outside the catalog range', async () => {
    const { service } = makeService();
    await expect(service.list(USER_ID, { year: 1999 })).rejects.toMatchObject({
      status: 422,
      code: 'HOLIDAY_KEY_INVALID',
    });
  });

  it('validates every key before touching the database', async () => {
    const { service, prisma } = makeService();
    await expect(
      service.import(USER_ID, { keys: ['vn-tet-nguyen-dan-2027', 'vn-khong-co-2027'] }),
    ).rejects.toMatchObject({
      status: 422,
      code: 'HOLIDAY_KEY_INVALID',
      details: { invalidKeys: ['vn-khong-co-2027'] },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('imports missing holidays as all-day events and skips already-added ones', async () => {
    const { service, tx, activity } = makeService([
      { id: 'evt-1', holidayKey: 'vn-quoc-khanh-2027' },
    ]);

    const result = await service.import(USER_ID, {
      keys: ['vn-tet-nguyen-dan-2027', 'vn-quoc-khanh-2027'],
    });

    expect(tx.event.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          userId: USER_ID,
          title: 'Tết Nguyên Đán',
          category: 'HOLIDAY',
          allDay: true,
          status: 'PLANNED',
          reminderMinutesBefore: 1440,
          holidayKey: 'vn-tet-nguyen-dan-2027',
          notes: null,
          startAt: new Date('2027-02-05T17:00:00.000Z'),
          endAt: new Date('2027-02-08T17:00:00.000Z'),
        }),
      ],
    });
    expect(result.skipped).toEqual([
      { key: 'vn-quoc-khanh-2027', reason: 'ALREADY_ADDED', eventId: 'evt-1' },
    ]);
    expect(result.created).toHaveLength(1);
    expect(result.reminderMinutesBefore).toBe(1440);
    expect(activity.log).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'calendar.holidays_imported' }),
    );
  });

  it('returns 409 for a single explicit key that is already added', async () => {
    const { service, tx } = makeService([{ id: 'evt-1', holidayKey: 'vn-quoc-khanh-2027' }]);
    await expect(service.import(USER_ID, { keys: ['vn-quoc-khanh-2027'] })).rejects.toMatchObject({
      status: 409,
      code: 'HOLIDAY_ALREADY_ADDED',
      details: { holidayKey: 'vn-quoc-khanh-2027', eventId: 'evt-1' },
    });
    expect(tx.event.createMany).not.toHaveBeenCalled();
  });

  it('re-runs once after losing a unique-index race', async () => {
    const { service, prisma } = makeService();
    prisma.$transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    const result = await service.import(USER_ID, {
      keys: ['vn-quoc-khanh-2027'],
      reminderMinutesBefore: null,
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(result.created).toHaveLength(1);
    expect(result.reminderMinutesBefore).toBeNull();
  });
});
