import { describe, expect, it, vi } from 'vitest';
import type { BudgetListResponse, BudgetQuery } from '@finmate/contracts';
import type { LedgerSummary, CategoryBreakdownRow } from '../../../common/ledger-metrics.service';
import { addDaysToDateOnly, dateOnlyToUtc } from '../../../common/date';
import { applyDeterministicOverrides, resolveMessageHints } from '../agent-loop';
import { createFinanceTools, type FinanceToolDeps } from './finance-tools';
import type { ToolContext } from './types';

const TODAY = '2026-12-23'; // Wednesday
const TODAY_UTC = new Date('2026-12-23T03:00:00.000Z');
const CTX: ToolContext = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: TODAY,
  now: TODAY_UTC,
};

const EMPTY_SUMMARY: LedgerSummary = {
  income: 0n,
  grossExpenses: 0n,
  refunds: 0n,
  netExpenses: 0n,
  netCashFlow: 0n,
  transactionCount: 0,
};

const RICH_SUMMARY: LedgerSummary = {
  income: 20000000n, // 200.000đ
  grossExpenses: 5500000n,
  refunds: 500000n,
  netExpenses: 5000000n, // 50.000đ
  netCashFlow: 15000000n,
  transactionCount: 4,
};

const BREAKDOWN: CategoryBreakdownRow[] = [
  {
    category: { id: 'cat-transport', name: 'Transport', icon: null, color: 'not-a-color' },
    grossExpenses: 1500000n,
    refunds: 0n,
    netExpenses: 1500000n,
  },
  {
    category: { id: 'cat-food', name: 'Food', icon: null, color: '#F5A9C7' },
    grossExpenses: 3000000n,
    refunds: 0n,
    netExpenses: 3000000n,
  },
  {
    category: { id: 'cat-empty', name: 'Empty', icon: null, color: '#72CDB1' },
    grossExpenses: 0n,
    refunds: 0n,
    netExpenses: 0n,
  },
  {
    category: { id: 'cat-other', name: 'Other', icon: null, color: '#A78BFA' },
    grossExpenses: 500000n,
    refunds: 0n,
    netExpenses: 500000n,
  },
];

const OVER_BUDGET: BudgetListResponse = {
  data: [
    {
      id: 'budget-1',
      year: 2026,
      month: 12,
      currency: 'VND',
      notes: null,
      items: [
        {
          id: 'item-1',
          category: { id: 'cat-food', name: 'Food', icon: null, color: '#F5A9C7' },
          plannedAmount: '1000000.00',
          actualAmount: '1200000.00',
          remaining: '-200000.00',
          utilizationPercent: '120.0',
          status: 'OVER',
        },
        {
          id: 'item-2',
          category: { id: 'cat-transport', name: 'Transport', icon: null, color: '#72CDB1' },
          plannedAmount: '500000.00',
          actualAmount: '450000.00',
          remaining: '50000.00',
          utilizationPercent: '90.0',
          status: 'WARNING',
        },
      ],
      totals: {
        planned: '1500000.00',
        actual: '1650000.00',
        remaining: '-150000.00',
        utilizationPercent: '110.0',
        status: 'OVER',
      },
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  summary: {
    planned: '1500000.00',
    actual: '1650000.00',
    remaining: '-150000.00',
    utilizationPercent: '110.0',
    status: 'OVER',
    unbudgetedNetExpenses: '0.00',
  },
};

interface SetupOptions {
  summary?: () => Promise<LedgerSummary>;
  breakdown?: () => Promise<CategoryBreakdownRow[]>;
  budgetList?: (userId: string, query: BudgetQuery) => Promise<BudgetListResponse>;
}

function setup(options: SetupOptions = {}) {
  const summary = vi.fn(options.summary ?? (async () => EMPTY_SUMMARY));
  const categoryBreakdown = vi.fn(options.breakdown ?? (async () => []));
  const budgetsList = vi.fn(
    options.budgetList ?? (async (): Promise<BudgetListResponse> => ({ data: [], summary: null })),
  );
  const transactionsList = vi.fn(async () => ({
    data: [] as Array<Record<string, unknown>>,
    meta: { page: 1, pageSize: 5, total: 0, totalPages: 0 },
  }));
  const tools = createFinanceTools({
    ledger: { summary, categoryBreakdown },
    transactions: { list: transactionsList },
    accounts: {
      list: vi.fn(async () => ({
        data: [],
        summary: { totalBalance: '0.00', liquidBalance: '0.00' },
      })),
    },
    categories: { list: vi.fn(async () => ({ data: [] })) },
    budgets: { list: budgetsList },
  } as unknown as FinanceToolDeps);
  const tool = (name: string) => {
    const found = tools.find((item) => item.name === name);
    if (!found) throw new Error(`missing tool ${name}`);
    return found;
  };
  return { tools, tool, summary, categoryBreakdown, budgetsList, transactionsList };
}

function summaryArgsFor(message: string): Record<string, unknown> {
  const hints = resolveMessageHints(message, TODAY, TODAY_UTC);
  return applyDeterministicOverrides(
    'get_spending_summary',
    { fromDate: '1999-01-01', toDate: '1999-01-02' },
    hints,
  );
}

describe('get_spending_summary date resolution (TS hints → tool args → ledger bounds)', () => {
  it.each([
    ['Hôm nay tiêu bao nhiêu?', '2026-12-23', '2026-12-23'],
    ['Tổng chi tiêu tuần này', '2026-12-21', '2026-12-23'],
    ['Tổng chi tiêu trong tuần', '2026-12-21', '2026-12-23'],
    ['3 ngày trước tiêu gì?', '2026-12-20', '2026-12-20'],
    ['3 ngày qua tôi chi bao nhiêu?', '2026-12-21', '2026-12-23'],
    ['xem chi tiêu 3 ngày gần đây', '2026-12-21', '2026-12-23'],
  ])('maps "%s" to %s..%s', async (message, fromDate, toDate) => {
    const { tool, summary } = setup();
    const args = summaryArgsFor(message);
    expect(args).toEqual({ fromDate, toDate });

    await tool('get_spending_summary').execute(args, CTX);

    expect(summary).toHaveBeenCalledTimes(1);
    expect(summary).toHaveBeenCalledWith(
      'user-1',
      dateOnlyToUtc(fromDate),
      dateOnlyToUtc(addDaysToDateOnly(toDate, 1)),
    );
  });

  it('summarizes totals deterministically, builds summary_card + pie chart, and drops invalid hex colors', async () => {
    const { tool } = setup({
      summary: async () => RICH_SUMMARY,
      breakdown: async () => BREAKDOWN,
    });

    const result = await tool('get_spending_summary').execute(
      { fromDate: '2026-12-20', toDate: TODAY },
      CTX,
    );

    const content = JSON.parse(result.content) as {
      fromDate: string;
      toDate: string;
      totalExpense: string;
      totalIncome: string;
      net: string;
      transactionCount: number;
      topCategories: Array<{ categoryName: string; amount: string; sharePercent: string | null }>;
    };
    expect(content).toMatchObject({
      fromDate: '2026-12-20',
      toDate: TODAY,
      totalExpense: '50000.00',
      totalIncome: '200000.00',
      net: '150000.00',
      transactionCount: 4,
    });
    expect(content.topCategories).toEqual([
      { categoryName: 'Food', amount: '30000.00', sharePercent: '60.0' },
      { categoryName: 'Transport', amount: '15000.00', sharePercent: '30.0' },
      { categoryName: 'Other', amount: '5000.00', sharePercent: '10.0' },
    ]);

    expect(result.suggestedMood).toBe('happy');
    expect(result.fallbackText).toContain('50.000đ');
    expect(result.fallbackText).toContain('200.000đ');
    expect(result.fallbackText).toContain('Chi nhiều nhất: Food (30.000đ, 60.0%)');

    expect(result.uiPayload?.summary_card).toEqual({
      title: 'Chi tiêu 20/12/2026 – 23/12/2026',
      fromDate: '2026-12-20',
      toDate: TODAY,
      totalExpense: '50000.00',
      totalIncome: '200000.00',
      net: '150000.00',
      transactionCount: 4,
    });
    const chart = result.uiPayload?.chart_data;
    expect(chart).toMatchObject({ type: 'pie', title: 'Chi tiêu theo danh mục' });
    expect(chart?.data).toEqual([
      { label: 'Food', value: 30000, color: '#F5A9C7' },
      { label: 'Transport', value: 15000 },
      { label: 'Other', value: 5000, color: '#A78BFA' },
    ]);
    expect(chart?.data[1]).not.toHaveProperty('color');
  });

  it('is empty-safe when there are no transactions in the range', async () => {
    const { tool } = setup();
    const result = await tool('get_spending_summary').execute(
      { fromDate: TODAY, toDate: TODAY },
      CTX,
    );
    expect(result.suggestedMood).toBe('encouragement');
    expect(result.fallbackText).toContain('chưa có giao dịch nào');
    expect(result.uiPayload?.summary_card?.totalExpense).toBe('0.00');
    expect(result.uiPayload?.chart_data).toBeUndefined();
  });

  it('suggests warning mood when net cash flow is negative', async () => {
    const { tool } = setup({
      summary: async () => ({
        ...EMPTY_SUMMARY,
        netExpenses: 100000n,
        netCashFlow: -100000n,
        transactionCount: 1,
      }),
    });
    const result = await tool('get_spending_summary').execute(
      { fromDate: TODAY, toDate: TODAY },
      CTX,
    );
    expect(result.suggestedMood).toBe('warning');
  });
});

describe('get_transactions amount bounds', () => {
  it('passes exact amount bounds to transactions.list and surfaces description/category', async () => {
    const { tool, transactionsList } = setup();
    transactionsList.mockResolvedValueOnce({
      data: [
        {
          transactionDate: '2026-12-22',
          type: 'EXPENSE',
          amount: '1000000.00',
          description: 'Học võ',
          category: { name: 'Other' },
          account: { name: 'Tiền mặt' },
        },
      ],
      meta: { page: 1, pageSize: 5, total: 1, totalPages: 1 },
    } as never);

    const result = await tool('get_transactions').execute(
      {
        fromDate: '2026-12-01',
        toDate: TODAY,
        minAmount: 1_000_000,
        maxAmount: 1_000_000,
      },
      CTX,
    );

    expect(transactionsList).toHaveBeenCalledWith('user-1', {
      page: 1,
      pageSize: 5,
      sort: 'date_desc',
      from: '2026-12-01',
      to: TODAY,
      minAmount: '1000000.00',
      maxAmount: '1000000.00',
    });
    const content = JSON.parse(result.content) as {
      fromDate: string;
      toDate: string;
      minAmount: string;
      maxAmount: string;
      totalMatching: number;
      transactions: Array<{ description: string; categoryName: string; amount: string }>;
    };
    expect(content).toMatchObject({
      fromDate: '2026-12-01',
      toDate: TODAY,
      minAmount: '1000000.00',
      maxAmount: '1000000.00',
      totalMatching: 1,
    });
    expect(content.transactions).toEqual([
      {
        date: '2026-12-22',
        type: 'EXPENSE',
        amount: '1000000.00',
        description: 'Học võ',
        categoryName: 'Other',
        accountName: 'Tiền mặt',
      },
    ]);
    expect(result.fallbackText).toContain('số tiền đúng 1.000.000đ');
    expect(result.fallbackText).toContain('Học võ');
    expect(result.fallbackText).toContain('Other');
    expect(result.suggestedMood).toBe('happy');
  });

  it('mentions the amount filter when no transaction matches', async () => {
    const { tool } = setup();
    const result = await tool('get_transactions').execute(
      {
        fromDate: '2026-12-01',
        toDate: TODAY,
        minAmount: 1_000_000,
        maxAmount: 1_000_000,
      },
      CTX,
    );
    expect(result.fallbackText).toContain('Không tìm thấy giao dịch nào phù hợp');
    expect(result.fallbackText).toContain('số tiền đúng 1.000.000đ');
    expect(result.suggestedMood).toBe('encouragement');
  });

  it('rejects reversed amount bounds before querying', async () => {
    const { tool, transactionsList } = setup();
    await expect(
      tool('get_transactions').execute({ minAmount: 2_000_000, maxAmount: 1_000_000 }, CTX),
    ).rejects.toThrow(/minAmount/);
    expect(transactionsList).not.toHaveBeenCalled();
  });
});

describe('get_budget_status', () => {
  it('returns an empty, gentle result when no budget exists for the month', async () => {
    const { tool, budgetsList } = setup();
    const result = await tool('get_budget_status').execute({}, CTX);

    expect(budgetsList).toHaveBeenCalledWith('user-1', { year: 2026, month: 12 });
    expect(JSON.parse(result.content)).toEqual({ month: '2026-12', hasBudget: false, items: [] });
    expect(result.fallbackText).toContain('chưa thiết lập ngân sách');
    expect(result.suggestedMood).toBe('encouragement');
    expect(result.uiPayload).toBeUndefined();
  });

  it('maps OVER to sad mood with a progress summary_card and bar chart data', async () => {
    const { tool, budgetsList } = setup({ budgetList: async () => OVER_BUDGET });
    const result = await tool('get_budget_status').execute({}, CTX);

    expect(budgetsList).toHaveBeenCalledWith('user-1', { year: 2026, month: 12 });
    expect(result.suggestedMood).toBe('sad');
    expect(result.fallbackText).toContain('vượt ngân sách');
    expect(result.fallbackText).toContain('110.0%');
    expect(result.uiPayload?.summary_card).toMatchObject({
      title: 'Ngân sách tháng 12/2026',
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
      budgetProgress: {
        planned: '1500000.00',
        actual: '1650000.00',
        remaining: '-150000.00',
        utilizationPercent: '110.0',
        status: 'OVER',
      },
    });
    expect(result.uiPayload?.chart_data).toEqual({
      type: 'bar',
      title: 'Ngân sách theo danh mục',
      seriesLabels: ['Kế hoạch', 'Thực tế'],
      data: [
        { label: 'Food', value: 1000000, secondaryValue: 1200000 },
        { label: 'Transport', value: 500000, secondaryValue: 450000 },
      ],
    });
  });

  it('uses the requested month and maps WARNING to warning mood', async () => {
    const warning: BudgetListResponse = {
      data: OVER_BUDGET.data.map((budget) => ({
        ...budget,
        totals: { ...budget.totals, status: 'WARNING' as const },
      })),
      summary: OVER_BUDGET.summary ? { ...OVER_BUDGET.summary, status: 'WARNING' as const } : null,
    };
    const { tool, budgetsList } = setup({ budgetList: async () => warning });
    const result = await tool('get_budget_status').execute({ month: '2026-11' }, CTX);

    expect(budgetsList).toHaveBeenCalledWith('user-1', { year: 2026, month: 11 });
    expect(result.suggestedMood).toBe('warning');
    expect(result.uiPayload?.summary_card?.fromDate).toBe('2026-11-01');
    expect(result.uiPayload?.summary_card?.toDate).toBe('2026-11-30');
  });

  it('maps a stable budget to encouragement', async () => {
    const stable: BudgetListResponse = {
      data: OVER_BUDGET.data.map((budget) => ({
        ...budget,
        totals: { ...budget.totals, status: 'OK' as const },
      })),
      summary: OVER_BUDGET.summary ? { ...OVER_BUDGET.summary, status: 'OK' as const } : null,
    };
    const { tool } = setup({ budgetList: async () => stable });
    const result = await tool('get_budget_status').execute({}, CTX);
    expect(result.suggestedMood).toBe('encouragement');
  });
});
