import { describe, expect, it, vi } from 'vitest';
import type { RecurringRuleDto } from '@finmate/contracts';
import { createRecurringTools } from './recurring-tools';
import type { ToolContext } from './types';

const CTX: ToolContext = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-23',
  now: new Date('2026-12-23T03:00:00.000Z'),
};

function rule(overrides: Partial<RecurringRuleDto>): RecurringRuleDto {
  return {
    id: 'rule-id',
    type: 'EXPENSE',
    amount: '260000.00',
    currency: 'VND',
    category: { id: 'cat-id', name: 'Giải trí', kind: 'EXPENSE' },
    account: { id: 'acc-id', name: 'Techcombank', type: 'BANK' },
    description: 'Netflix',
    notes: null,
    frequency: 'MONTHLY',
    interval: 1,
    startDate: '2026-01-28',
    endDate: null,
    nextOccurrenceDate: '2026-12-28',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const NETFLIX = rule({});
const GYM = rule({
  description: 'Phòng gym',
  amount: '100000.00',
  frequency: 'WEEKLY',
  startDate: '2026-12-02',
  nextOccurrenceDate: '2026-12-30',
});
const SALARY = rule({
  type: 'INCOME',
  description: 'Lương',
  amount: '20000000.00',
  category: { id: 'cat-2', name: 'Lương', kind: 'INCOME' },
  startDate: '2026-01-05',
  nextOccurrenceDate: '2027-01-05',
});
const PAUSED = rule({ description: 'Spotify', amount: '59000.00', isActive: false });
const ENDED = rule({
  description: 'Trả góp điện thoại',
  amount: '1500000.00',
  isActive: false,
  endDate: '2026-11-28',
  nextOccurrenceDate: '2026-12-28',
});

function toolsWith(rules: RecurringRuleDto[]) {
  const list = vi.fn(async (_userId: string, query: { includeInactive?: boolean }) => ({
    data: rules.filter((item) => query.includeInactive || item.isActive),
  }));
  const tools = new Map(
    createRecurringTools({ recurring: { list } as never }).map((tool) => [tool.name, tool]),
  );
  const run = (name: string, args: Record<string, unknown> = {}) =>
    tools.get(name)!.execute(args, CTX);
  return { list, run };
}

describe('recurring tools (read-only, §4.3.9)', () => {
  it('get_recurring_rules lists running rules with next date, monthly equivalent and the manage link', async () => {
    const { list, run } = toolsWith([NETFLIX, GYM, SALARY, PAUSED, ENDED]);
    const result = await run('get_recurring_rules');

    expect(list).toHaveBeenCalledWith('user-1', { includeInactive: false });
    const content = JSON.parse(result.content) as {
      total: number;
      rules: Array<Record<string, unknown>>;
    };
    expect(content.total).toBe(3);
    expect(content.rules[0]).toEqual({
      description: 'Netflix',
      type: 'EXPENSE',
      amount: '260000.00',
      frequency: 'hằng tháng',
      status: 'ACTIVE',
      nextOccurrenceDate: '2026-12-28',
      endDate: null,
      categoryName: 'Giải trí',
      accountName: 'Techcombank',
      monthlyEquivalent: '260000.00',
    });
    expect(result.content).not.toContain('rule-id');
    expect(result.fallbackText).toContain(
      '• Netflix — chi 260.000đ hằng tháng, lần tới 28/12/2026',
    );
    expect(result.fallbackText).toContain('/settings?tab=recurring');
  });

  it('get_recurring_rules PAUSED returns paused rules only, never ended ones', async () => {
    const { list, run } = toolsWith([NETFLIX, PAUSED, ENDED]);
    const result = await run('get_recurring_rules', { status: 'PAUSED' });

    expect(list).toHaveBeenCalledWith('user-1', { includeInactive: true });
    const content = JSON.parse(result.content) as { rules: Array<{ description: string }> };
    expect(content.rules.map((item) => item.description)).toEqual(['Spotify']);
    expect(result.fallbackText).toContain('Spotify — chi 59.000đ hằng tháng (tạm dừng)');

    const none = await toolsWith([NETFLIX]).run('get_recurring_rules', { status: 'PAUSED' });
    expect(none.fallbackText).toContain('Không có khoản định kỳ nào đang tạm dừng.');
  });

  it('get_upcoming_recurring_occurrences lists pending dates in the window with totals', async () => {
    const { run } = toolsWith([NETFLIX, GYM, SALARY, PAUSED, ENDED]);
    const result = await run('get_upcoming_recurring_occurrences', { days: 14 });

    const content = JSON.parse(result.content) as {
      fromDate: string;
      toDate: string;
      totalOccurrences: number;
      expenseTotal: string;
      incomeTotal: string;
      occurrences: Array<{ date: string; description: string }>;
    };
    expect(content.fromDate).toBe('2026-12-23');
    expect(content.toDate).toBe('2027-01-06');
    expect(content.occurrences.map((item) => `${item.date} ${item.description}`)).toEqual([
      '2026-12-28 Netflix',
      '2026-12-30 Phòng gym',
      '2027-01-05 Lương',
      '2027-01-06 Phòng gym',
    ]);
    expect(content.totalOccurrences).toBe(4);
    expect(content.expenseTotal).toBe('460000.00');
    expect(content.incomeTotal).toBe('20000000.00');
    expect(result.fallbackText).toContain('(chi 460.000đ, thu 20.000.000đ)');
    expect(result.fallbackText).toContain('• 28/12/2026 — Netflix: chi 260.000đ');
  });

  it('get_upcoming_recurring_occurrences says so when nothing comes due', async () => {
    const result = await toolsWith([PAUSED]).run('get_upcoming_recurring_occurrences', {});
    expect(result.fallbackText).toContain('Trong 30 ngày tới không có khoản định kỳ nào đến hạn.');
  });

  it('get_recurring_burden normalizes to a month and warns when recurring spend exceeds income', async () => {
    const { run } = toolsWith([NETFLIX, GYM, SALARY, PAUSED, ENDED]);
    const result = await run('get_recurring_burden');
    const content = JSON.parse(result.content) as Record<string, unknown>;
    expect(content).toMatchObject({
      monthlyExpense: '693333.00',
      monthlyIncome: '20000000.00',
      monthlyNet: '19306667.00',
      expenseShareOfIncomePercent: '3.5',
      expenseCount: 2,
      incomeCount: 1,
      expenseByFrequency: {
        WEEKLY: { count: 1, monthlyEquivalent: '433333.00' },
        MONTHLY: { count: 1, monthlyEquivalent: '260000.00' },
      },
    });
    expect(content).not.toHaveProperty('warning');
    expect(result.fallbackText).toContain('2 khoản chi định kỳ, tổng khoảng 693.333đ/tháng');
    expect(result.fallbackText).toContain('• Phòng gym — 433.333đ/tháng (100.000đ hằng tuần)');

    const heavy = await toolsWith([
      rule({ amount: '9000000.00' }),
      rule({ type: 'INCOME', description: 'Lương', amount: '8000000.00' }),
    ]).run('get_recurring_burden');
    expect(JSON.parse(heavy.content)).toHaveProperty('warning');
    expect(heavy.fallbackText).toContain('chi định kỳ đang vượt thu nhập định kỳ');
    expect(heavy.suggestedMood).toBe('warning');

    const noIncome = await toolsWith([NETFLIX]).run('get_recurring_burden');
    expect(noIncome.fallbackText).toContain('Bạn chưa có khoản thu định kỳ để so sánh.');
  });
});
