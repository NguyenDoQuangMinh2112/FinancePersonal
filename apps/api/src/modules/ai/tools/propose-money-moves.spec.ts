import { describe, expect, it, vi } from 'vitest';
import { createMoneyMoveTools } from './propose-money-moves';

const CTX = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-28',
  now: new Date('2026-12-28T05:00:00Z'),
};
const DAY = '2026-12-28';

const account = (id: string, name: string, type = 'BANK') => ({ id, name, type });
const expense = (id: string, remainingRefundable: string) => ({
  id,
  description: 'Đơn Shopee',
  transactionDate: '2026-12-20',
  remainingRefundable,
  account: { name: 'MoMo' },
});

function makeTools(expenses: unknown[] = []) {
  const deps = {
    accounts: {
      list: vi.fn(async () => ({
        data: [
          account('a-vcb', 'Vietcombank'),
          account('a-momo', 'MoMo', 'E_WALLET'),
          account('a-fund', 'Quỹ du lịch - Savings', 'SAVINGS'),
        ],
      })),
    },
    savingsGoals: {
      list: vi.fn(async () => ({
        data: [{ id: 'g-1', name: 'Du lịch', account: { id: 'a-fund' } }],
      })),
    },
    transactions: { list: vi.fn(async () => ({ data: expenses })) },
  };
  const [transfer, contribution, refund] = createMoneyMoveTools(deps as never);
  return { transfer: transfer!, contribution: contribution!, refund: refund!, deps };
}

const move = { amount: 2_000_000, transactionDate: DAY };

describe('money move proposal tools', () => {
  it('drafts a transfer between the two named wallets', async () => {
    const { transfer } = makeTools();
    const result = await transfer.execute(
      { ...move, fromAccountName: 'vietcombank', toAccountName: 'momo' },
      CTX,
    );

    expect(result.proposal).toMatchObject({
      actionType: 'create_transfer',
      payload: { fromAccountId: 'a-vcb', toAccountId: 'a-momo', amount: '2000000' },
    });
    // Database ids never go back to the model.
    expect(result.content).not.toContain('a-vcb');
  });

  it('asks instead of picking a wallet the user does not have', async () => {
    const { transfer } = makeTools();
    await expect(
      transfer.execute({ ...move, fromAccountName: 'ACB', toAccountName: 'momo' }, CTX),
    ).rejects.toThrow('Chưa xác định được ví "ACB"');
  });

  it('drafts a contribution to the named fund', async () => {
    const { contribution } = makeTools();
    const result = await contribution.execute(
      { ...move, direction: 'CONTRIBUTE', goalName: 'quỹ du lịch', accountName: 'momo' },
      CTX,
    );

    expect(result.proposal).toMatchObject({
      actionType: 'create_goal_contribution',
      payload: { goalId: 'g-1', direction: 'CONTRIBUTE', fromAccountId: 'a-momo' },
    });
  });

  it('drafts a refund against the one matching expense', async () => {
    const { refund } = makeTools([expense('t-1', '300000.00')]);
    const result = await refund.execute(
      { amount: 200_000, transactionDate: DAY, originalDescription: 'Shopee' },
      CTX,
    );

    expect(result.proposal).toMatchObject({
      actionType: 'create_refund',
      payload: { transactionId: 't-1', amount: '200000' },
    });
  });

  it.each([
    ['none has enough left', [expense('t-1', '100000.00')], 'Không tìm thấy'],
    ['two fit', [expense('t-1', '300000.00'), expense('t-2', '300000.00')], 'Có nhiều'],
  ])('asks when %s', async (_case, expenses, message) => {
    const { refund } = makeTools(expenses);
    await expect(
      refund.execute({ amount: 200_000, transactionDate: DAY, originalDescription: 'Shopee' }, CTX),
    ).rejects.toThrow(message);
  });
});
