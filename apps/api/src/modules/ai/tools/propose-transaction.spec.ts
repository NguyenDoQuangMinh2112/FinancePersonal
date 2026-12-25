import type { DefaultAccountRule } from '@finmate/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createProposeTransactionsTool } from './propose-transaction';

const ctx = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-22',
  now: new Date('2026-12-22T05:00:00.000Z'),
};

function makeTool(rules: DefaultAccountRule[] = []) {
  return createProposeTransactionsTool({
    accounts: {
      list: vi.fn(async () => ({
        data: [
          { id: 'acc-cash', name: 'Tiền mặt', type: 'CASH' },
          { id: 'acc-momo', name: 'Ví MoMo', type: 'EWALLET' },
        ],
      })),
    } as never,
    memories: { defaultAccountRules: vi.fn(async () => rules) },
    categories: {
      list: vi.fn(async () => ({
        data: [
          { id: 'cat-food', name: 'Food', kind: 'EXPENSE' },
          { id: 'cat-other', name: 'Other', kind: 'EXPENSE' },
          { id: 'cat-income', name: 'Other Income', kind: 'INCOME' },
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

  it('warns about an unknown wallet and applies the saved rule to spending only', async () => {
    const tool = makeTool([
      {
        type: 'DEFAULT_ACCOUNT_FOR_CATEGORY',
        categoryKeyword: 'an uong',
        accountKeyword: 'momo',
      },
    ]);
    const item = { transactionDate: '2026-12-22', categoryName: 'Food' };

    const result = await tool.execute(
      {
        items: [
          { ...item, type: 'EXPENSE', amount: 45000, accountName: 'Techcombank' },
          { ...item, type: 'EXPENSE', amount: 30000 },
          { ...item, type: 'INCOME', amount: 20000 },
        ],
      },
      ctx,
    );

    const payloads = result.proposals!.map((proposal) => proposal.payload);
    expect(payloads.map((payload) => (payload as { accountId: string }).accountId)).toEqual([
      'acc-cash',
      'acc-momo',
      'acc-cash',
    ]);
    expect(payloads[0]).toMatchObject({
      accountMatchWarning: {
        requestedAccountName: 'Techcombank',
        availableAccountNames: ['Tiền mặt', 'Ví MoMo'],
        reason: 'not_found',
      },
    });
    expect(payloads[1]).not.toHaveProperty('accountMatchWarning');
    expect(result.fallbackText).toContain('chưa xác định được ví “Techcombank”');
  });
});
