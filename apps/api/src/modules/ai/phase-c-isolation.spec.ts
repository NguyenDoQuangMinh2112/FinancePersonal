import { describe, expect, it, vi } from 'vitest';
import { RecurringTransactionsService } from '../recurring-transactions/recurring-transactions.service';
import { ShoppingService } from '../shopping/shopping.service';
import { ToolRegistryService } from './tool-registry.service';
import type { ToolContext } from './tools/types';

/**
 * Cross-user isolation for the Phase C tools: the real services build the Prisma `where`
 * from ToolContext.userId (the JWT), never from model arguments.
 */
const CTX: ToolContext = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-23',
  now: new Date('2026-12-23T03:00:00.000Z'),
};
const INTRUDER = 'user-2';

function makeRegistry() {
  const prisma = {
    recurringTransaction: { findMany: vi.fn(async () => []) },
    shoppingItem: { findMany: vi.fn(async () => []) },
  };
  const transactions = { requireUserTimezone: vi.fn(async () => 'Asia/Ho_Chi_Minh') };
  const events = {
    list: vi.fn(async () => ({
      data: [
        {
          id: 'event-tet',
          title: 'Tết 2027',
          startAt: '2027-02-06T00:00:00.000Z',
          endAt: '2027-02-07T00:00:00.000Z',
        },
      ],
    })),
  };
  const shopping = new ShoppingService(prisma as never, transactions as never, {} as never);
  const recurring = new RecurringTransactionsService(prisma as never, {} as never);
  const unused = {} as never;
  const registry = new ToolRegistryService(
    unused,
    transactions as never,
    unused,
    unused,
    unused,
    unused,
    unused,
    events as never,
    unused,
    shopping,
    unused,
    unused,
    unused,
    unused,
    unused,
    recurring,
    unused,
  );
  return { registry, prisma, transactions, events };
}

describe('Phase C tools only read the authenticated user', () => {
  it.each([
    ['get_recurring_rules', { status: 'ALL' }],
    ['get_upcoming_recurring_occurrences', { days: 30, type: 'EXPENSE' }],
    ['get_recurring_burden', {}],
  ])('%s scopes Prisma to ctx.userId even when the model passes a userId', async (name, args) => {
    const { registry, prisma } = makeRegistry();
    await registry.execute(name, { ...args, userId: INTRUDER, ownerId: INTRUDER }, CTX);

    expect(prisma.recurringTransaction.findMany).toHaveBeenCalledTimes(1);
    const [query] = prisma.recurringTransaction.findMany.mock.calls[0] as unknown as [
      { where: Record<string, unknown> },
    ];
    expect(query.where).toMatchObject({ userId: 'user-1', deletedAt: null });
    expect(JSON.stringify(query)).not.toContain(INTRUDER);
  });

  it.each([
    ['get_shopping_list', { status: 'PLANNED', overdue: true, eventName: 'Tết' }],
    ['get_shopping_summary', { eventName: 'Tết', dueSoonDays: 14 }],
  ])('%s scopes Prisma, timezone and event lookup to ctx.userId', async (name, args) => {
    const { registry, prisma, transactions, events } = makeRegistry();
    // A raw eventId from the model is not part of the schema and is dropped.
    await registry.execute(
      name,
      { ...args, userId: INTRUDER, eventId: '00000000-0000-4000-8000-000000000002' },
      CTX,
    );

    expect(events.list).toHaveBeenCalledWith('user-1', expect.any(Object));
    expect(transactions.requireUserTimezone).toHaveBeenCalledWith('user-1');
    const [query] = prisma.shoppingItem.findMany.mock.calls[0] as unknown as [
      { where: Record<string, unknown> },
    ];
    expect(query.where).toMatchObject({ userId: 'user-1', deletedAt: null, eventId: 'event-tet' });
    expect(JSON.stringify(query)).not.toContain(INTRUDER);
    expect(JSON.stringify(query)).not.toContain('00000000-0000-4000-8000-000000000002');
  });
});
