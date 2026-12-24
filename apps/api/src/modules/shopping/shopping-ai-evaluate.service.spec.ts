import { describe, expect, it, vi } from 'vitest';
import { ShoppingAiEvaluateService } from './shopping-ai-evaluate.service';

const USER = 'user-1';
const ITEM = 'item-1';
const NOW = new Date('2026-12-23T03:00:00.000Z');

function makeService(
  options: {
    item?: { id: string; name: string; estimatedPrice: string } | null;
    liquidBalance?: string;
    budget?: { planned: string; actual: string } | null;
    holidays?: Array<{ title: string; daysUntil: number; isAdded: boolean }>;
    llmText?: string;
  } = {},
) {
  const cache = new Map<string, unknown>();
  const prisma = {
    user: { findFirst: vi.fn(async () => ({ timezone: 'Asia/Ho_Chi_Minh' })) },
    shoppingItem: {
      findFirst: vi.fn(async () =>
        options.item === null
          ? null
          : (options.item ?? { id: ITEM, name: 'Tai nghe', estimatedPrice: '2000000.00' }),
      ),
    },
    aiInsightCache: {
      findUnique: vi.fn(
        async ({ where }: { where: { userId_kind_scopeKey_dataHash: { dataHash: string } } }) => {
          const payload = cache.get(where.userId_kind_scopeKey_dataHash.dataHash);
          return payload ? { payload } : null;
        },
      ),
      upsert: vi.fn(
        async ({
          where,
          create,
        }: {
          where: { userId_kind_scopeKey_dataHash: { dataHash: string } };
          create: { payload: unknown };
        }) => {
          cache.set(where.userId_kind_scopeKey_dataHash.dataHash, create.payload);
          return create;
        },
      ),
    },
  };
  const accounts = {
    list: vi.fn(async () => ({
      data: [],
      summary: {
        totalBalance: options.liquidBalance ?? '5000000.00',
        liquidBalance: options.liquidBalance ?? '5000000.00',
      },
    })),
  };
  const budgets = {
    list: vi.fn(async () => ({
      data: [],
      summary:
        options.budget === null
          ? null
          : {
              planned: options.budget?.planned ?? '10000000.00',
              actual: options.budget?.actual ?? '2000000.00',
              remaining: '8000000.00',
              utilizationPercent: '20.0',
              status: 'OK',
            },
    })),
  };
  const holidays = {
    listUpcoming: vi.fn(async () => ({
      data: (options.holidays ?? []).map((h) => ({
        key: 'k',
        title: h.title,
        date: '2026-12-31',
        daysUntil: h.daysUntil,
        category: 'HOLIDAY',
        miloMood: 'celebration',
        defaultChecklist: [],
        isAdded: h.isAdded,
      })),
      days: 30,
      fromDate: '2026-12-23',
    })),
  };
  const llm = {
    generate: vi.fn(async () => ({
      provider: options.llmText ? 'groq' : 'rules',
      model: options.llmText ? 'gpt-oss-120b' : null,
      turn: options.llmText ? { text: options.llmText, toolCalls: [] } : null,
    })),
  };
  const service = new ShoppingAiEvaluateService(
    prisma as never,
    accounts as never,
    budgets as never,
    holidays as never,
    llm as never,
  );
  return { service, prisma, accounts, budgets, holidays, llm };
}

describe('ShoppingAiEvaluateService', () => {
  it('returns BUY_NOW when the balance and budget can absorb the purchase', async () => {
    const { service, llm } = makeService({
      llmText: JSON.stringify({ miloAdvice: 'Mua được nhé.', miloMood: 'happy' }),
    });
    const result = await service.evaluate(USER, ITEM, 'req-1', NOW);

    expect(llm.generate).toHaveBeenCalledTimes(1);
    expect(result.verdict).toBe('BUY_NOW');
    expect(result.impactSummary.price).toBe('2000000.00');
    expect(result.impactSummary.balanceAfterPurchase).toBe('3000000.00');
    expect(result.impactSummary.balanceImpactPercent).toBe('40.0');
    expect(result.impactSummary.budgetRemainingAfter).toBe('6000000.00');
    expect(result.miloAdvice).toBe('Mua được nhé.');
    expect(result.cached).toBe(false);
  });

  it('returns WAIT_NEXT_MONTH when the purchase would overrun this month budget', async () => {
    const { service } = makeService({
      budget: { planned: '3000000.00', actual: '2000000.00' },
      liquidBalance: '50000000.00',
    });
    const result = await service.evaluate(USER, ITEM, 'req-1', NOW);
    expect(result.verdict).toBe('WAIT_NEXT_MONTH');
    expect(result.impactSummary.budgetRemainingAfter).toBe('-1000000.00');
    expect(result.miloMood).toBe('encouragement');
  });

  it('returns SAVE_WEEKLY with a weekly saving target when the balance would go negative', async () => {
    const { service } = makeService({ liquidBalance: '500000.00' });
    const result = await service.evaluate(USER, ITEM, 'req-1', NOW);
    expect(result.verdict).toBe('SAVE_WEEKLY');
    // shortfall 1,500,000 over 4 weeks = 375,000/week
    expect(result.weeklySavingTarget).toBe('375000.00');
    expect(result.miloMood).toBe('warning');
  });

  it('serves the cache on the second call without calling the LLM again', async () => {
    const { service, llm } = makeService({
      llmText: JSON.stringify({ miloAdvice: 'ok', miloMood: 'happy' }),
    });
    const first = await service.evaluate(USER, ITEM, 'req-1', NOW);
    const second = await service.evaluate(USER, ITEM, 'req-2', NOW);
    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(llm.generate).toHaveBeenCalledTimes(1);
  });

  it('falls back to deterministic advice when the LLM fails', async () => {
    const { service } = makeService();
    const result = await service.evaluate(USER, ITEM, 'req-1', NOW);
    expect(result.miloAdvice).toContain('Tai nghe');
    expect(result.verdict).toBe('BUY_NOW');
  });

  it('throws not found for an item the user does not own (IDOR isolation)', async () => {
    const { service } = makeService({ item: null });
    await expect(service.evaluate(USER, ITEM, 'req-1', NOW)).rejects.toThrow(
      /Shopping item not found/,
    );
  });

  it('includes the nearest upcoming holiday when one is within 30 days', async () => {
    const { service } = makeService({
      holidays: [
        { title: 'Tết Dương lịch', daysUntil: 9, isAdded: false },
        { title: 'Noel', daysUntil: 1, isAdded: true },
      ],
    });
    const result = await service.evaluate(USER, ITEM, 'req-1', NOW);
    expect(result.impactSummary.upcomingHoliday).toEqual({
      title: 'Tết Dương lịch',
      daysUntil: 9,
    });
  });
});
