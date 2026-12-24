import { describe, expect, it, vi } from 'vitest';
import { createInsightTools, findByName, type InsightToolDeps } from './insight-tools';
import { ToolError, type ToolContext } from './types';

const CTX: ToolContext = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-22',
  now: new Date('2026-12-22T03:00:00.000Z'),
};

function toolOf(deps: Partial<InsightToolDeps>, name: string) {
  const tool = createInsightTools(deps as InsightToolDeps).find((item) => item.name === name);
  if (!tool) throw new Error(`missing tool ${name}`);
  return tool;
}

const ACCOUNTS = {
  data: [
    { id: 'acc-1', name: 'Tiền mặt', type: 'CASH', balance: '150000.00', isArchived: false },
    { id: 'acc-2', name: 'Techcombank', type: 'BANK', balance: '9000000.00', isArchived: false },
  ],
  summary: { totalBalance: '9150000.00', liquidBalance: '9150000.00' },
};

describe('get_monthly_report', () => {
  const report = {
    period: { year: 2026, month: 11, from: '2026-11-01', to: '2026-11-30' },
    currency: 'VND',
    summary: {
      income: '20000000.00',
      grossExpenses: '8200000.00',
      refunds: '200000.00',
      netExpenses: '8000000.00',
      netCashFlow: '12000000.00',
      actualSavings: '12000000.00',
      plannedSavings: '10000000.00',
      savingsVariance: '2000000.00',
      transactionCount: 42,
    },
    unbudgetedNetExpenses: '500000.00',
    budgetTotals: {
      planned: '8000000.00',
      actual: '7000000.00',
      remaining: '1000000.00',
      utilizationPercent: '87.5',
      status: 'WARNING',
    },
    budgets: [],
    categories: [
      {
        category: { id: 'c1', name: 'Ăn uống', icon: null, color: null },
        grossExpenses: '3000000.00',
        refunds: '0.00',
        netExpenses: '3000000.00',
        sharePercent: '37.5',
      },
      {
        category: { id: 'c2', name: 'Trống', icon: null, color: null },
        grossExpenses: '0.00',
        refunds: '0.00',
        netExpenses: '0.00',
        sharePercent: '0.0',
      },
    ],
  };

  it('reports the requested month for the authenticated user', async () => {
    const reports = { monthly: vi.fn(async () => report) };
    const result = await toolOf({ reports } as never, 'get_monthly_report').execute(
      { month: '2026-11' },
      CTX,
    );

    expect(reports.monthly).toHaveBeenCalledWith('user-1', { year: 2026, month: 11 });
    expect(result.fallbackText).toContain('Báo cáo tháng 11/2026: thu 20.000.000đ, chi 8.000.000đ');
    expect(result.fallbackText).toContain('Tiết kiệm thực tế 12.000.000đ / kế hoạch 10.000.000đ.');
    expect(result.fallbackText).toContain('Chi ngoài ngân sách: 500.000đ.');
    expect(result.fallbackText).toContain('Chi nhiều nhất: Ăn uống (3.000.000đ, 37.5%).');
    expect(result.suggestedMood).toBe('warning');
    expect(result.uiPayload?.summary_card).toMatchObject({
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      budgetProgress: { status: 'WARNING', utilizationPercent: '87.5' },
    });
    expect(result.uiPayload?.chart_data?.data).toEqual([{ label: 'Ăn uống', value: 3_000_000 }]);
    expect(JSON.parse(result.content).topCategories).toHaveLength(1);
  });

  it('defaults to the current month and answers gently when it is empty', async () => {
    const reports = {
      monthly: vi.fn(async () => ({
        ...report,
        summary: { ...report.summary, transactionCount: 0 },
      })),
    };
    const result = await toolOf({ reports } as never, 'get_monthly_report').execute({}, CTX);

    expect(reports.monthly).toHaveBeenCalledWith('user-1', { year: 2026, month: 12 });
    expect(result.fallbackText).toContain('Tháng 12/2026 bạn chưa có giao dịch nào');
    expect(result.uiPayload).toBeUndefined();
  });
});

describe('get_daily_budget_status', () => {
  it('says the allowance is off without reading transactions', async () => {
    const dailyBudget = { get: vi.fn(async () => null) };
    const transactions = { list: vi.fn() };
    const result = await toolOf(
      { dailyBudget, transactions } as never,
      'get_daily_budget_status',
    ).execute({}, CTX);

    expect(dailyBudget.get).toHaveBeenCalledWith('user-1');
    expect(transactions.list).not.toHaveBeenCalled();
    expect(JSON.parse(result.content)).toEqual({ enabled: false });
    expect(result.fallbackText).toContain('chưa bật hạn mức chi tiêu mỗi ngày');
  });

  it('applies the /budgets page math to included-category spending only', async () => {
    const dailyBudget = {
      get: vi.fn(async () => ({
        enabled: true,
        totalAmount: '60000.00',
        startDate: '2026-12-22',
        days: 2,
        includedCategoryIds: ['cat-food'],
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
    };
    const expense = (amount: string, categoryId: string) => ({
      amount,
      transactionDate: '2026-12-22',
      category: { id: categoryId },
    });
    const transactions = {
      list: vi.fn(async () => ({
        data: [expense('50000.00', 'cat-food'), expense('5000000.00', 'cat-housing')],
        meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 },
      })),
    };
    const result = await toolOf(
      { dailyBudget, transactions } as never,
      'get_daily_budget_status',
    ).execute({}, CTX);

    expect(transactions.list).toHaveBeenCalledWith('user-1', {
      type: 'EXPENSE',
      from: '2026-12-22',
      to: '2026-12-23',
      page: 1,
      pageSize: 100,
      sort: 'date_asc',
    });
    expect(result.fallbackText).toContain('bạn được tiêu 30.000đ, đã tiêu 50.000đ, vượt 20.000đ.');
    expect(result.fallbackText).toContain('Ngày mai được tiêu 10.000đ (giảm từ 30.000đ');
    expect(result.suggestedMood).toBe('warning');
    expect(JSON.parse(result.content)).toMatchObject({
      status: 'TODAY_OVER',
      remainingBudget: '10000.00',
    });
    expect(result.uiPayload?.summary_card?.budgetProgress?.status).toBe('OVER');
  });
});

describe('get_account_activity', () => {
  it('summarizes one account by name, newest activity first', async () => {
    const item = (date: string, direction: 'IN' | 'OUT', amount: string, description: string) => ({
      kind: 'TRANSACTION',
      businessDate: date,
      subtype: direction === 'IN' ? 'INCOME' : 'EXPENSE',
      direction,
      amount,
      description,
      category: null,
      counterpartyName: null,
    });
    const accounts = {
      list: vi.fn(async () => ACCOUNTS),
      activityList: vi.fn(async () => ({
        data: [
          item('2026-12-01', 'IN', '200000.00', 'Lương'),
          item('2026-12-10', 'OUT', '50000.00', 'Ăn trưa'),
          item('2026-12-20', 'OUT', '30000.00', 'Cà phê'),
        ],
        meta: { page: 1, pageSize: 1000, total: 3, totalPages: 1 },
      })),
    };
    const result = await toolOf({ accounts } as never, 'get_account_activity').execute(
      { accountName: 'techcombank', limit: 2 },
      CTX,
    );

    expect(accounts.list).toHaveBeenCalledWith('user-1', { includeArchived: true });
    expect(accounts.activityList).toHaveBeenCalledWith('user-1', 'acc-2', {
      from: '2026-11-23',
      to: '2026-12-22',
      page: 1,
      pageSize: 1000,
    });
    const content = JSON.parse(result.content);
    expect(content).toMatchObject({ totalIn: '200000.00', totalOut: '80000.00', activityCount: 3 });
    expect(content.recent.map((row: { date: string }) => row.date)).toEqual([
      '2026-12-20',
      '2026-12-10',
    ]);
    expect(result.fallbackText).toContain(
      'Tài khoản Techcombank từ 23/11/2026 đến 22/12/2026: tiền vào 200.000đ, tiền ra 80.000đ (3 giao dịch).',
    );
    expect(result.fallbackText).toContain('• 20/12/2026 — Cà phê: -30.000đ');
  });

  it('rejects unknown names, reversed ranges and oversized ranges with a ToolError', async () => {
    const accounts = {
      list: vi.fn(async () => ACCOUNTS),
      activityList: vi.fn(async () => ({
        data: [],
        meta: { page: 1, pageSize: 1000, total: 1500, totalPages: 2 },
      })),
    };
    const tool = toolOf({ accounts } as never, 'get_account_activity');

    const unknown = tool.execute({ accountName: 'Vietcombank' }, CTX);
    await expect(unknown).rejects.toBeInstanceOf(ToolError);
    await expect(unknown).rejects.toThrow(/"Vietcombank".*Tiền mặt, Techcombank/);
    expect(accounts.activityList).not.toHaveBeenCalled();

    await expect(
      tool.execute({ accountName: 'Tiền mặt', fromDate: '2026-12-10', toDate: '2026-12-01' }, CTX),
    ).rejects.toThrow('fromDate phải trước hoặc bằng toDate.');
    await expect(tool.execute({ accountName: 'Tiền mặt' }, CTX)).rejects.toThrow(/quá nhiều/);
  });
});

describe('get_goal_contributions', () => {
  const goals = {
    data: [
      {
        id: 'goal-1',
        name: 'Quỹ du lịch Đà Lạt',
        status: 'ACTIVE',
        targetAmount: '10000000.00',
        currentBalance: '2500000.00',
        progressPercent: '25.0',
      },
    ],
    summary: { totalBalance: '2500000.00', totalTarget: '10000000.00', activeCount: 1 },
  };

  it('lists recent contributions of the goal matched by name', async () => {
    const savingsGoals = {
      list: vi.fn(async () => goals),
      listContributions: vi.fn(async () => ({
        data: [
          {
            contributionDate: '2026-12-20',
            direction: 'CONTRIBUTE',
            amount: '500000.00',
            note: null,
            fromAccount: { id: 'acc-2', name: 'Techcombank', type: 'BANK' },
            toAccount: { id: 'acc-9', name: 'Tiết kiệm du lịch', type: 'SAVINGS' },
            runningBalance: '2500000.00',
          },
        ],
        meta: { page: 1, pageSize: 3, total: 4, totalPages: 2 },
      })),
    };
    const result = await toolOf({ savingsGoals } as never, 'get_goal_contributions').execute(
      { goalName: 'du lịch', direction: 'CONTRIBUTE', limit: 3 },
      CTX,
    );

    expect(savingsGoals.list).toHaveBeenCalledWith('user-1', {});
    expect(savingsGoals.listContributions).toHaveBeenCalledWith('user-1', 'goal-1', {
      page: 1,
      pageSize: 3,
      direction: 'CONTRIBUTE',
    });
    expect(result.fallbackText).toContain(
      'Mục tiêu Quỹ du lịch Đà Lạt hiện có 2.500.000đ / 10.000.000đ (25.0%); 4 lần nạp',
    );
    expect(result.fallbackText).toContain('• 20/12/2026 — Nạp +500.000đ từ Techcombank');
    expect(JSON.parse(result.content).totalMatching).toBe(4);
  });

  it('rejects an unknown goal name with the available goals', async () => {
    const savingsGoals = { list: vi.fn(async () => goals), listContributions: vi.fn() };
    const result = toolOf({ savingsGoals } as never, 'get_goal_contributions').execute(
      { goalName: 'Mua nhà' },
      CTX,
    );
    await expect(result).rejects.toBeInstanceOf(ToolError);
    await expect(result).rejects.toThrow(/"Mua nhà".*Quỹ du lịch Đà Lạt/);
    expect(savingsGoals.listContributions).not.toHaveBeenCalled();
  });
});

describe('findByName', () => {
  it('matches whole words before partial names and prefers active items', () => {
    const accounts = [
      { name: 'MB' },
      { name: 'Techcombank Lương' },
      { name: 'Tiền mặt', isArchived: true },
      { name: 'Tiền mặt' },
    ];
    expect(findByName(accounts, 'Techcombank')).toBe(accounts[1]);
    expect(findByName(accounts, 'tài khoản MB')).toBe(accounts[0]);
    expect(findByName(accounts, 'techcom')).toBe(accounts[1]);
    expect(findByName(accounts, 'tien mat')).toBe(accounts[3]);
    expect(findByName([{ name: 'Nhà' }, { name: 'Du lịch Nhật Bản' }], 'du lịch Nhật')?.name).toBe(
      'Du lịch Nhật Bản',
    );
    expect(findByName(accounts, 'Vietcombank')).toBeNull();
  });
});

describe('get_annual_report', () => {
  const month = (value: number, netExpenses: string) => ({
    month: value,
    income: '10000000.00',
    grossExpenses: netExpenses,
    refunds: '0.00',
    netExpenses,
    netCashFlow: '2500000.00',
    actualSavings: '2500000.00',
    plannedSavings: '0.00',
    budgetPlanned: '0.00',
    budgetActual: '0.00',
  });
  const report = {
    period: { year: 2026, from: '2026-01-01', to: '2026-12-31' },
    currency: 'VND',
    summary: {
      income: '120000000.00',
      grossExpenses: '90000000.00',
      refunds: '0.00',
      netExpenses: '90000000.00',
      netCashFlow: '30000000.00',
      actualSavings: '30000000.00',
      plannedSavings: '0.00',
      savingsVariance: '0.00',
      annualSavingsTarget: '60000000.00',
      annualSavingsProgressPercent: '50.0',
      targetVariance: '-30000000.00',
      transactionCount: 240,
    },
    monthly: Array.from({ length: 12 }, (_, index) => month(index + 1, '7500000.00')),
    categories: [
      {
        category: { id: 'cat-1', name: 'Ăn uống', icon: null, color: null },
        grossExpenses: '30000000.00',
        refunds: '0.00',
        netExpenses: '30000000.00',
        sharePercent: '33.3',
      },
    ],
    unbudgetedNetExpenses: '0.00',
    bestMonth: { month: 3, netCashFlow: '8000000.00' },
    worstMonth: { month: 11, netCashFlow: '-2000000.00' },
    annualGoals: [
      { title: 'Mua nhà', status: 'ACTIVE', progressPercent: '40.0' },
      { title: 'Du lịch', status: 'ACHIEVED', progressPercent: '100.0' },
      { title: 'Bỏ', status: 'CANCELLED', progressPercent: null },
    ],
    savingsGoals: [],
  };

  it('summarizes the current year for the authenticated user', async () => {
    const reports = { annual: vi.fn(async () => report) };
    const result = await toolOf({ reports } as never, 'get_annual_report').execute({}, CTX);

    expect(reports.annual).toHaveBeenCalledWith('user-1', { year: 2026 }, CTX.now);
    expect(result.fallbackText).toContain(
      'Năm 2026: thu 120.000.000đ, chi 90.000.000đ (240 giao dịch), dòng tiền ròng +30.000.000đ.',
    );
    expect(result.fallbackText).toContain('/ mục tiêu năm 60.000.000đ (50.0%).');
    expect(result.fallbackText).toContain(
      'Tháng tốt nhất: 3/2026 (+8.000.000đ); kém nhất: 11/2026 (-2.000.000đ).',
    );
    expect(result.fallbackText).toContain('Chi nhiều nhất: Ăn uống (30.000.000đ, 33.3%).');
    expect(result.fallbackText).toContain('Mục tiêu năm: đã đạt 1/2.');
    expect(result.uiPayload?.chart_data?.data).toHaveLength(12);
  });

  it('answers gently for a future year without data', async () => {
    const empty = { ...report, summary: { ...report.summary, transactionCount: 0 } };
    const reports = { annual: vi.fn(async () => empty) };
    const result = await toolOf({ reports } as never, 'get_annual_report').execute(
      { year: 2027 },
      CTX,
    );
    expect(reports.annual).toHaveBeenCalledWith('user-1', { year: 2027 }, CTX.now);
    expect(result.fallbackText).toContain('Năm 2027 bạn chưa có giao dịch nào');
    expect(JSON.parse(result.content).monthly).toEqual([]);
  });
});

describe('get_event_detail', () => {
  const summary = (id: string, title: string, startAt: string, endAt: string) => ({
    id,
    title,
    startAt,
    endAt,
  });
  const detail = {
    id: 'ev-new',
    title: 'Du lịch Đà Lạt',
    location: 'Đà Lạt',
    category: 'TRAVEL',
    status: 'PLANNED',
    allDay: true,
    startAt: '2027-01-09T17:00:00.000Z',
    endAt: '2027-01-12T17:00:00.000Z',
    totals: {
      estimatedCost: '5000000.00',
      actualCost: '1200000.00',
      variance: '3800000.00',
      utilizationPercent: '24.0',
    },
    costLines: [
      {
        title: 'Khách sạn',
        category: { id: 'cat-1', name: 'Du lịch', icon: null, color: null },
        plannedAmount: '3000000.00',
        actualAmount: '1200000.00',
        transaction: { id: 'tx-1' },
      },
      {
        title: 'Ăn uống',
        category: null,
        plannedAmount: '2000000.00',
        actualAmount: '0.00',
        transaction: null,
      },
    ],
    checklistItems: [
      { title: 'Đặt vé', isDone: true },
      { title: 'Mang áo ấm', isDone: false },
    ],
    scheduleItems: [{ title: 'Ra sân bay', startAt: '2027-01-10T00:00:00.000Z' }],
    shoppingItems: [
      { name: 'Áo khoác', status: 'PLANNED', estimatedPrice: '800000.00', actualPrice: null },
    ],
  };

  it('picks the upcoming event by accent-free name and compares planned vs spent', async () => {
    const events = {
      list: vi.fn(async () => ({
        data: [
          summary(
            'ev-old',
            'Du lịch Đà Lạt',
            '2025-12-25T01:00:00.000Z',
            '2025-12-28T01:00:00.000Z',
          ),
          summary(
            'ev-new',
            'Du lịch Đà Lạt',
            '2027-01-09T17:00:00.000Z',
            '2027-01-12T17:00:00.000Z',
          ),
        ],
      })),
      get: vi.fn(async () => detail),
    };
    const result = await toolOf({ events } as never, 'get_event_detail').execute(
      { eventName: 'da lat' },
      CTX,
    );

    const [userId, query] = events.list.mock.calls[0] as unknown as [
      string,
      { from: string; to: string },
    ];
    expect(userId).toBe('user-1');
    expect(Date.parse(query.from)).toBeLessThan(CTX.now.getTime());
    expect(Date.parse(query.to)).toBeGreaterThan(CTX.now.getTime());
    expect(events.get).toHaveBeenCalledWith('user-1', 'ev-new');
    expect(result.fallbackText).toContain('Du lịch Đà Lạt — 10/01/2027 – 12/01/2027 tại Đà Lạt.');
    expect(result.fallbackText).toContain(
      'Chi phí dự trù 5.000.000đ, đã chi 1.200.000đ → còn cần chi 3.800.000đ.',
    );
    expect(result.fallbackText).toContain('Checklist 1/2, còn: Mang áo ấm.');
    expect(result.fallbackText).toContain('Lịch trình tiếp theo: Ra sân bay lúc');
    expect(result.fallbackText).toContain('Mua sắm: còn 1/1 món chưa mua.');
    expect(result.suggestedMood).toBe('reminder');
    expect(result.uiPayload?.summary_card?.budgetProgress).toMatchObject({
      remaining: '3800000.00',
      status: 'OK',
    });
    expect(JSON.parse(result.content)).toMatchObject({
      remainingToSpend: '3800000.00',
      overBudget: '0.00',
    });
  });

  it('flags overspending and rejects unknown names with the available events', async () => {
    const over = {
      ...detail,
      totals: { ...detail.totals, actualCost: '6000000.00', utilizationPercent: '120.0' },
    };
    const events = {
      list: vi.fn(async () => ({
        data: [summary('ev-new', 'Du lịch Đà Lạt', detail.startAt, detail.endAt)],
      })),
      get: vi.fn(async () => over),
    };
    const result = await toolOf({ events } as never, 'get_event_detail').execute(
      { eventName: 'Đà Lạt' },
      CTX,
    );
    expect(result.fallbackText).toContain('vượt dự trù 1.000.000đ');
    expect(result.suggestedMood).toBe('warning');

    const missing = toolOf({ events } as never, 'get_event_detail').execute(
      { eventName: 'Sinh nhật mẹ' },
      CTX,
    );
    await expect(missing).rejects.toBeInstanceOf(ToolError);
    await expect(missing).rejects.toThrow(/"Sinh nhật mẹ".*Du lịch Đà Lạt/);
  });
});

describe('simulate_forecast', () => {
  const row = (month: string, netCashFlow: string, closing: string) => ({
    month,
    openingLiquidBalance: '0.00',
    baselineIncome: '20000000.00',
    baselineExpenses: '15000000.00',
    plannedShopping: '0.00',
    plannedEvents: '0.00',
    adjustmentIncome: '0.00',
    adjustmentExpenses: '0.00',
    totalIncome: '20000000.00',
    totalExpenses: '15000000.00',
    netCashFlow,
    closingLiquidBalance: closing,
    negativeCashFlow: netCashFlow.startsWith('-'),
  });
  const forecastResult = {
    currency: 'VND',
    horizon: {
      startMonth: '2027-01',
      horizonMonths: 3,
      startDate: '2027-01-01',
      endDate: '2027-03-31',
    },
    assumptions: {
      baselineMode: 'TRAILING_3_MONTHS',
      trailingMonths: ['2026-09', '2026-10', '2026-11'],
      monthlyIncome: '20000000.00',
      monthlyExpenses: '15000000.00',
      openingLiquidBalance: '10000000.00',
      openingLiquidBalanceSource: 'DERIVED_CURRENT',
      includePlannedShopping: true,
      includePlannedEvents: true,
      safetyBuffer: '5000000.00',
    },
    months: [
      row('2027-01', '5000000.00', '15000000.00'),
      row('2027-02', '-15000000.00', '0.00'),
      row('2027-03', '5000000.00', '5000000.00'),
    ],
    totals: {
      income: '62000000.00',
      expenses: '67000000.00',
      netCashFlow: '-5000000.00',
      plannedShopping: '0.00',
      plannedEvents: '0.00',
      adjustmentIncome: '4000000.00',
      adjustmentExpenses: '20000000.00',
      endingLiquidBalance: '5000000.00',
      minimumLiquidBalance: '0.00',
      negativeCashFlowMonths: ['2027-02'],
    },
    annualAssessment: [
      {
        year: 2027,
        annualSavingsTarget: '60000000.00',
        projectedAnnualSavings: '-5000000.00',
        attainmentPercent: null,
        variance: '-65000000.00',
        complete: false,
      },
    ],
    unscheduledShoppingTotal: '0.00',
    warnings: [
      {
        code: 'NEGATIVE_CASH_FLOW',
        month: '2027-02',
        message: 'Projected expenses exceed income.',
      },
      { code: 'BUFFER_BREACH', month: '2027-02', message: 'Below buffer.' },
    ],
  };

  it('maps what-if args onto the forecast contract and labels the answer as an estimate', async () => {
    const forecast = { simulate: vi.fn(async () => forecastResult) };
    const result = await toolOf({ forecast } as never, 'simulate_forecast').execute(
      {
        horizonMonths: 3,
        safetyBuffer: 5_000_000,
        adjustments: [
          { label: 'Mua xe', direction: 'EXPENSE', amount: 20_000_000, startMonth: '2027-02' },
          {
            label: 'Tăng lương',
            direction: 'INCOME',
            amount: 2_000_000,
            startMonth: '2027-02',
            repeatMonthly: true,
          },
        ],
      },
      CTX,
    );

    expect(forecast.simulate).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        horizonMonths: 3,
        baselineMode: 'TRAILING_3_MONTHS',
        safetyBuffer: '5000000.00',
        includePlannedShopping: true,
        includePlannedEvents: true,
        adjustments: [
          {
            label: 'Mua xe',
            direction: 'EXPENSE',
            amount: '20000000.00',
            startMonth: '2027-02',
            endMonth: null,
          },
          {
            label: 'Tăng lương',
            direction: 'INCOME',
            amount: '2000000.00',
            startMonth: '2027-02',
            endMonth: '2027-03',
          },
        ],
      }),
      CTX.now,
    );
    expect(result.fallbackText).toContain('Dự báo ước tính 3 tháng (01/2027 → 03/2027)');
    expect(result.fallbackText).toContain('thấp nhất 0đ (tháng 02/2027)');
    expect(result.fallbackText).toContain('dưới mức an toàn 5.000.000đ từ tháng 02/2027');
    expect(result.fallbackText).toContain(
      'Mục tiêu tiết kiệm năm 2027: dự kiến -5.000.000đ / 60.000.000đ.',
    );
    expect(result.fallbackText).toContain('Đây chỉ là ước tính');
    expect(result.suggestedMood).toBe('warning');
    expect(result.uiPayload?.chart_data?.data.map((point) => point.value)).toEqual([
      15_000_000, 0, 5_000_000,
    ]);
  });

  it('uses a custom baseline only with both amounts and keeps adjustments inside the horizon', async () => {
    const forecast = { simulate: vi.fn(async () => forecastResult) };
    const tool = toolOf({ forecast } as never, 'simulate_forecast');

    await tool.execute(
      { horizonMonths: 3, monthlyIncome: 25_000_000, monthlyExpenses: 18_000_000 },
      CTX,
    );
    expect(forecast.simulate).toHaveBeenLastCalledWith(
      'user-1',
      expect.objectContaining({
        baselineMode: 'CUSTOM',
        customMonthlyIncome: '25000000.00',
        customMonthlyExpenses: '18000000.00',
      }),
      CTX.now,
    );

    await expect(tool.execute({ monthlyIncome: 25_000_000 }, CTX)).rejects.toThrow(
      /monthlyIncome và monthlyExpenses/,
    );
    await expect(
      tool.execute(
        {
          horizonMonths: 3,
          adjustments: [
            { label: 'Thưởng', direction: 'INCOME', amount: 1_000_000, startMonth: '2026-12' },
          ],
        },
        CTX,
      ),
    ).rejects.toThrow(/kỳ dự báo 2027-01 đến 2027-03/);
    expect(forecast.simulate).toHaveBeenCalledTimes(1);
  });
});

describe('get_financial_overview', () => {
  const report = {
    period: { year: 2026, month: 12, from: '2026-12-01', to: '2026-12-31' },
    currency: 'VND',
    summary: {
      income: '20000000.00',
      grossExpenses: '8000000.00',
      refunds: '0.00',
      netExpenses: '8000000.00',
      netCashFlow: '12000000.00',
      actualSavings: '12000000.00',
      plannedSavings: '10000000.00',
      savingsVariance: '2000000.00',
      transactionCount: 30,
    },
    unbudgetedNetExpenses: '0.00',
    budgetTotals: {
      planned: '10000000.00',
      actual: '8000000.00',
      remaining: '2000000.00',
      utilizationPercent: '80.0',
      status: 'OK',
    },
    budgets: [],
    categories: [
      {
        category: { id: 'c1', name: 'Ăn uống', icon: null, color: null },
        grossExpenses: '5000000.00',
        refunds: '0.00',
        netExpenses: '5000000.00',
        sharePercent: '62.5',
      },
      {
        category: { id: 'c2', name: 'Di chuyển', icon: null, color: null },
        grossExpenses: '3000000.00',
        refunds: '0.00',
        netExpenses: '3000000.00',
        sharePercent: '37.5',
      },
    ],
  };

  it('returns income, expense, net savings rate, balances, top 3 categories and budget status', async () => {
    const reports = { monthly: vi.fn(async () => report) };
    const accounts = { list: vi.fn(async () => ACCOUNTS) };
    const result = await toolOf({ reports, accounts } as never, 'get_financial_overview').execute(
      { month: '2026-12' },
      CTX,
    );

    expect(reports.monthly).toHaveBeenCalledWith('user-1', { year: 2026, month: 12 });
    expect(accounts.list).toHaveBeenCalledWith('user-1', { includeArchived: false });
    expect(result.fallbackText).toContain('Tổng quan tài chính tháng 12/2026');
    expect(result.fallbackText).toContain('tiết kiệm ròng +12.000.000đ');
    expect(result.fallbackText).toContain('tỷ lệ tiết kiệm 60.0%');
    expect(result.fallbackText).toContain('Tổng số dư tài khoản hiện tại: 9.150.000đ');
    expect(result.fallbackText).toContain('Ăn uống 5.000.000đ (62.5%)');
    expect(result.fallbackText).toContain(
      'Ngân sách tháng: đã dùng 8.000.000đ / 10.000.000đ (80.0%)',
    );
    expect(result.uiPayload?.summary_card?.title).toBe('Tổng quan tài chính tháng 12/2026');
    expect(result.uiPayload?.summary_card?.net).toBe('12000000.00');
    expect(result.uiPayload?.chart_data?.type).toBe('pie');
    expect(result.uiPayload?.chart_data?.data.map((point) => point.label)).toEqual([
      'Ăn uống',
      'Di chuyển',
    ]);
    expect(result.suggestedMood).toBe('happy');
  });

  it('defaults to the current month and handles an empty month without numbers', async () => {
    const empty = {
      ...report,
      summary: {
        ...report.summary,
        transactionCount: 0,
        income: '0.00',
        netExpenses: '0.00',
        netCashFlow: '0.00',
      },
      budgetTotals: null,
      categories: [],
    };
    const reports = { monthly: vi.fn(async () => empty) };
    const accounts = { list: vi.fn(async () => ACCOUNTS) };
    const result = await toolOf({ reports, accounts } as never, 'get_financial_overview').execute(
      {},
      CTX,
    );
    expect(reports.monthly).toHaveBeenCalledWith('user-1', { year: 2026, month: 12 });
    expect(result.fallbackText).toContain('chưa có giao dịch nào');
    expect(result.fallbackText).toContain('Tổng số dư hiện tại: 9.150.000đ');
    expect(result.uiPayload).toBeUndefined();
    expect(result.suggestedMood).toBe('encouragement');
  });
});
