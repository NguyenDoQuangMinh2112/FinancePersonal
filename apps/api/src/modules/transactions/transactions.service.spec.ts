import { describe, expect, it, vi } from 'vitest';
import { TransactionsService } from './transactions.service';

const USER_ID = 'user-1';
const ACCOUNT_ID = '00000000-0000-4000-8000-000000000003';
const CATEGORY_ID = '00000000-0000-4000-8000-000000000002';

const input = {
  type: 'EXPENSE' as const,
  amount: '45000.00',
  categoryId: CATEGORY_ID,
  transactionDate: '2020-01-01',
  accountId: ACCOUNT_ID,
  description: 'Cà phê',
};

function makeHarness() {
  const detail = { id: 'tx-1', amount: '45000.00' };
  const tx = {
    user: { findFirst: vi.fn(async () => ({ timezone: 'Asia/Ho_Chi_Minh' })) },
    account: {
      findFirst: vi.fn(async () => ({
        id: ACCOUNT_ID,
        userId: USER_ID,
        name: 'Tiền mặt',
        isArchived: false,
      })),
    },
    category: {
      findFirst: vi.fn(async () => ({
        id: CATEGORY_ID,
        userId: USER_ID,
        kind: 'EXPENSE',
        isArchived: false,
      })),
    },
    transaction: { create: vi.fn(async () => ({})) },
  };
  const prisma = {
    user: { findFirst: vi.fn(async () => ({ timezone: 'Asia/Ho_Chi_Minh' })) },
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
  };
  const balances = { balanceCentsForAccount: vi.fn(async () => 10_000_000n) };
  const activity = {
    log: vi.fn(async (_client: unknown, _input: unknown) => undefined),
  };
  const notifications = { evaluateBudgetsForTransactionDate: vi.fn(async () => undefined) };
  const service = new TransactionsService(
    prisma as never,
    balances as never,
    activity as never,
    notifications as never,
  );
  vi.spyOn(service, 'buildDetail').mockResolvedValue(detail as never);
  return { service, prisma, tx, activity, notifications, detail };
}

describe('TransactionsService.create transaction participation', () => {
  it('uses a caller-provided tx without opening a nested transaction or firing notifications', async () => {
    const harness = makeHarness();

    const result = await harness.service.create(USER_ID, input, false, harness.tx as never);

    expect(result).toBe(harness.detail);
    expect(harness.prisma.$transaction).not.toHaveBeenCalled();
    expect(harness.tx.user.findFirst).toHaveBeenCalledWith({
      where: { id: USER_ID, deletedAt: null },
      select: { timezone: true },
    });
    expect(harness.tx.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: USER_ID,
        accountId: ACCOUNT_ID,
        categoryId: CATEGORY_ID,
        amount: '45000.00',
        description: 'Cà phê',
      }),
    });
    expect(harness.activity.log).toHaveBeenCalledWith(
      harness.tx,
      expect.objectContaining({ action: 'transaction.created', userId: USER_ID }),
    );
    expect(harness.notifications.evaluateBudgetsForTransactionDate).not.toHaveBeenCalled();
  });

  it('does not write on dryRun even inside a caller-provided tx', async () => {
    const harness = makeHarness();

    const result = await harness.service.create(USER_ID, input, true, harness.tx as never);

    expect(result).toMatchObject({ valid: true });
    expect(harness.tx.transaction.create).not.toHaveBeenCalled();
    expect(harness.activity.log).not.toHaveBeenCalled();
    expect(harness.prisma.$transaction).not.toHaveBeenCalled();
    expect(harness.notifications.evaluateBudgetsForTransactionDate).not.toHaveBeenCalled();
  });

  it('still owns its transaction and notifies after commit when no tx is passed', async () => {
    const harness = makeHarness();

    const result = await harness.service.create(USER_ID, input, false);

    expect(result).toEqual(harness.detail);
    expect(harness.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(harness.tx.transaction.create).toHaveBeenCalledTimes(1);
    expect(harness.notifications.evaluateBudgetsForTransactionDate).toHaveBeenCalledTimes(1);
  });
});
