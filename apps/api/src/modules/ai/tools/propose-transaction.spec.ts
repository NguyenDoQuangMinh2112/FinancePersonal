import { describe, expect, it, vi } from 'vitest';
import { createProposeTransactionsTool } from './propose-transaction';

const ctx = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-22',
  now: new Date('2026-12-22T05:00:00.000Z'),
};

function makeTool() {
  return createProposeTransactionsTool({
    accounts: {
      list: vi.fn(async () => ({ data: [{ id: 'acc-cash', type: 'CASH' }] })),
    } as never,
    categories: {
      list: vi.fn(async () => ({
        data: [
          { id: 'cat-food', name: 'Food', kind: 'EXPENSE' },
          { id: 'cat-other', name: 'Other', kind: 'EXPENSE' },
        ],
      })),
    } as never,
  });
}

describe('propose_transactions', () => {
  it('drafts one pending proposal per item and never writes', async () => {
    const result = await makeTool().execute(
      {
        items: [
          {
            type: 'EXPENSE',
            amount: 30000,
            transactionDate: '2026-12-22',
            description: 'Ăn trưa',
            categoryName: 'Food',
          },
          { type: 'EXPENSE', amount: 23000, transactionDate: '2026-12-22', description: 'Mua rau' },
        ],
      },
      ctx,
    );

    expect(result.proposal).toBeUndefined();
    expect(result.proposals?.map((proposal) => proposal.payload)).toEqual([
      expect.objectContaining({ amount: '30000', categoryId: 'cat-food', accountId: 'acc-cash' }),
      expect.objectContaining({ amount: '23000', categoryId: 'cat-other', description: 'Mua rau' }),
    ]);
    expect(result.fallbackText).toContain('tổng chi 53.000đ');
    // Vietnamese DD/MM/YYYY in the card title and in Milo's reply, never ISO.
    expect(result.proposals?.map((proposal) => proposal.summaryVi)).toEqual([
      'Chi 30.000đ — Ăn trưa (22/12/2026)',
      'Chi 23.000đ — Mua rau (22/12/2026)',
    ]);
    expect(result.fallbackText).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
