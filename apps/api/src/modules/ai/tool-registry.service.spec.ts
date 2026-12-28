import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DOMAIN_TOOL_PACKS, routeVnIntent } from '../../domain/assistant/vn-intent-router';
import { ToolRegistryService } from './tool-registry.service';
import type { ToolContext } from './tools/types';

const CTX: ToolContext = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-21',
  now: new Date('2026-12-21T03:00:00.000Z'),
};

const TOOL_NAMES = [
  'get_spending_summary',
  'get_transactions',
  'get_account_balances',
  'get_budget_status',
  'compare_periods',
  'get_savings_goals',
  'get_annual_goals',
  'get_upcoming_events',
  'get_upcoming_holidays',
  'get_shopping_list',
  'get_shopping_summary',
  'estimate_purchase_impact',
  'get_financial_overview',
  'get_monthly_report',
  'get_daily_budget_status',
  'get_account_activity',
  'get_goal_contributions',
  'get_annual_report',
  'get_event_detail',
  'simulate_forecast',
  'get_holiday_catalog',
  'propose_event_draft',
  'get_recurring_rules',
  'get_upcoming_recurring_occurrences',
  'get_recurring_burden',
  'propose_transaction',
  'propose_transactions',
  'propose_event',
  'propose_memory',
  'propose_transfer',
  'propose_goal_contribution',
  'propose_refund',
];

function makeRegistry() {
  const ledger = {
    summary: vi.fn(async () => ({
      income: 0n,
      grossExpenses: 0n,
      refunds: 0n,
      netExpenses: 0n,
      netCashFlow: 0n,
      transactionCount: 0,
    })),
    categoryBreakdown: vi.fn(async () => []),
  };
  const transactions = {
    list: vi.fn(async () => ({ data: [], meta: { page: 1, pageSize: 5, total: 0 } })),
  };
  const accounts = {
    list: vi.fn(async () => ({
      data: [],
      summary: { totalBalance: '0.00', liquidBalance: '0.00' },
    })),
  };
  const categories = { list: vi.fn(async () => ({ data: [] })) };
  const budgets = { list: vi.fn(async () => ({ data: [], summary: null })) };
  const savingsGoals = {
    list: vi.fn(async () => ({
      data: [],
      summary: { totalBalance: '0.00', totalTarget: '0.00', activeCount: 0 },
    })),
  };
  const annualGoals = {
    list: vi.fn(async () => ({
      data: [],
      summary: {
        year: 2026,
        goalCount: 0,
        actualAnnualSavings: '0.00',
        annualSavingsTarget: '0.00',
      },
    })),
  };
  const events = { list: vi.fn(async () => ({ data: [] })) };
  const eventsHoliday = {
    listUpcoming: vi.fn(async () => ({
      data: [
        {
          key: 'noel-2026',
          title: 'Đêm Giáng sinh (Noel) 2026',
          date: '2026-12-24',
          daysUntil: 3,
          category: 'HOLIDAY',
          miloMood: 'celebration',
          defaultChecklist: ['a', 'b', 'c', 'd'],
          isAdded: false,
        },
      ],
      days: 90,
      fromDate: CTX.todayLocal,
    })),
  };
  const shopping = {
    list: vi.fn(async () => ({
      data: [],
      meta: { total: 0 },
      summary: {
        plannedEstimatedTotal: '0.00',
        overdueCount: 0,
        purchasedActualThisMonth: '0.00',
      },
    })),
  };

  const registry = new ToolRegistryService(
    ledger as never,
    transactions as never,
    accounts as never,
    categories as never,
    budgets as never,
    savingsGoals as never,
    annualGoals as never,
    events as never,
    eventsHoliday as never,
    shopping as never,
    { monthly: vi.fn(), annual: vi.fn() } as never,
    { get: vi.fn(async () => null) } as never,
    { simulate: vi.fn() } as never,
    { list: vi.fn() } as never,
    { create: vi.fn() } as never,
    { list: vi.fn(async () => ({ data: [] })) } as never,
    { has: vi.fn(async () => false) } as never,
  );
  return { registry, ledger, transactions, accounts, categories, budgets, eventsHoliday };
}

function selectedNames(registry: ToolRegistryService, message: string): string[] {
  return registry.selectByName(routeVnIntent(message).toolNames).map((tool) => tool.name);
}

describe('ToolRegistryService', () => {
  it('registers 23 L0 read-only tools, one L1 simulator and eight L2 propose-only tools', () => {
    const { registry } = makeRegistry();
    expect(registry.list().map((tool) => tool.name)).toEqual(TOOL_NAMES);
    const l2 = registry.list().filter((tool) => tool.level === 'L2');
    expect(l2.map((tool) => tool.name)).toEqual([
      'propose_event_draft',
      'propose_transaction',
      'propose_transactions',
      'propose_event',
      'propose_memory',
      'propose_transfer',
      'propose_goal_contribution',
      'propose_refund',
    ]);
    const l1 = registry.list().filter((tool) => tool.level === 'L1');
    expect(l1.map((tool) => tool.name)).toEqual(['simulate_forecast']);
    expect(registry.list().filter((tool) => tool.level === 'L0')).toHaveLength(23);
    for (const tool of registry.list()) {
      expect(tool.description.length).toBeGreaterThan(10);
      expect(tool.statusMessage.length).toBeGreaterThan(0);
    }
  });

  it('converts tool input schemas to shared LLM tool specs via Zod (no $schema)', () => {
    const { registry } = makeRegistry();
    const specs = registry.toLlmTools([registry.get('get_spending_summary')!]);
    expect(specs).toHaveLength(1);
    const [spec] = specs;
    expect(spec?.name).toBe('get_spending_summary');
    expect(spec?.inputSchema).not.toHaveProperty('$schema');
    expect(spec?.inputSchema.type).toBe('object');
    expect(spec?.inputSchema.required).toEqual(['fromDate', 'toDate']);
    const properties = spec?.inputSchema.properties as Record<string, unknown>;
    expect(Object.keys(properties).sort()).toEqual(['categoryName', 'fromDate', 'toDate']);

    const txSpec = registry.toLlmTools([registry.get('get_transactions')!])[0];
    const txProperties = txSpec?.inputSchema.properties as Record<string, unknown>;
    expect(Object.keys(txProperties)).toEqual(
      expect.arrayContaining(['minAmount', 'maxAmount', 'keyword', 'categoryName']),
    );
  });

  it('registers every tool the domain router can advertise', () => {
    const { registry } = makeRegistry();
    for (const name of Object.values(DOMAIN_TOOL_PACKS).flat()) {
      expect(registry.get(name), name).toBeDefined();
    }
  });

  it('selects the routed domain tools in registry order', () => {
    const { registry } = makeRegistry();

    // Pure greeting → no tools advertised (saves Free Tier tokens).
    expect(selectedNames(registry, 'xin chào')).toEqual([]);
    expect(selectedNames(registry, 'hello')).toEqual([]);

    expect(selectedNames(registry, 'Hôm nay tiêu bao nhiêu?')).toEqual([
      'get_spending_summary',
      'get_transactions',
      'get_account_balances',
      'get_account_activity',
    ]);
    // Intentional change: comparisons get the reports pack instead of every ledger tool.
    expect(selectedNames(registry, 'So sánh với tháng trước')).toEqual([
      'get_spending_summary',
      'compare_periods',
      'get_monthly_report',
      'get_annual_report',
    ]);
    // Intentional change: "mục tiêu" no longer drags in the ledger tools.
    expect(selectedNames(registry, 'Mục tiêu tiết kiệm của tôi')).toEqual([
      'get_savings_goals',
      'get_annual_goals',
      'get_goal_contributions',
    ]);

    // Amount rules are unchanged.
    expect(selectedNames(registry, 'cà phê 30 nghìn')).toEqual(['propose_transaction']);
    expect(selectedNames(registry, 'Tháng này 1 triệu tôi dùng cho việc gì?')).toEqual([
      'get_transactions',
    ]);
    expect(selectedNames(registry, 'Nếu mua 5 triệu có ảnh hưởng ngân sách không?')).not.toContain(
      'propose_transaction',
    );

    // Intentional change: unrecognized messages get a small default pack, not every tool.
    const fallback = selectedNames(registry, 'zzz qqq');
    expect(fallback).toEqual(TOOL_NAMES.filter((name) => DOMAIN_TOOL_PACKS.general.includes(name)));
    expect(fallback.length).toBeLessThan(TOOL_NAMES.length);

    for (const message of ['Tết này cần chuẩn bị bao nhiêu tiền?', 'Hạn mức hôm nay?']) {
      expect(new Set(selectedNames(registry, message))).toEqual(
        new Set(routeVnIntent(message).toolNames),
      );
    }
  });

  it('validates arguments with Zod and returns concise Vietnamese errors to the model', async () => {
    const { registry, ledger } = makeRegistry();

    await expect(
      registry.execute(
        'get_spending_summary',
        { fromDate: '2026-13-01', toDate: '2026-12-21' },
        CTX,
      ),
    ).rejects.toThrow(/Tham số không hợp lệ cho get_spending_summary/);
    expect(ledger.summary).not.toHaveBeenCalled();

    await expect(
      registry.execute('get_spending_summary', { fromDate: '2026-12-21' }, CTX),
    ).rejects.toThrow(/toDate/);

    await expect(registry.execute('get_upcoming_events', { days: 0 }, CTX)).rejects.toThrow(
      /Tham số không hợp lệ cho get_upcoming_events: days/,
    );
  });

  it('executes get_upcoming_holidays with deterministic engine data and isAdded', async () => {
    const { registry, eventsHoliday } = makeRegistry();
    const result = await registry.execute('get_upcoming_holidays', { days: 90 }, CTX);
    expect(eventsHoliday.listUpcoming).toHaveBeenCalledWith('user-1', 90);
    const content = JSON.parse(result.content) as {
      days: number;
      totalUpcoming: number;
      suggestedReply: string;
      holidays: Array<{ key: string; date: string; isAdded: boolean }>;
      featuredChecklist: { holidayKey: string; items: string[] };
    };
    expect(content.days).toBe(90);
    expect(content.totalUpcoming).toBe(1);
    expect(content.holidays[0]).toMatchObject({
      key: 'noel-2026',
      date: '2026-12-24',
      isAdded: false,
    });
    expect(content.holidays[0]).not.toHaveProperty('defaultChecklist');
    expect(content.featuredChecklist).toEqual({
      holidayKey: 'noel-2026',
      items: ['a', 'b', 'c'],
    });
    expect(content.suggestedReply).toBe(result.fallbackText);
    expect(result.fallbackText).toContain('Đêm Giáng sinh (Noel) 2026');
    expect(result.fallbackText).toContain('24/12/2026');
    expect(result.fallbackText).toContain('Gợi ý chuẩn bị cho Đêm Giáng sinh (Noel) 2026');
    expect(result.suggestedMood).toBe('celebration');

    await expect(registry.execute('get_upcoming_holidays', { days: 367 }, CTX)).rejects.toThrow(
      /Tham số không hợp lệ cho get_upcoming_holidays: days/,
    );
  });

  it('keeps holiday answers short and focuses on the holiday the user asked about', async () => {
    const { registry, eventsHoliday } = makeRegistry();
    const makeHoliday = (
      key: string,
      title: string,
      date: string,
      daysUntil: number,
      defaultChecklist: string[],
    ) => ({
      key,
      title,
      date,
      daysUntil,
      category: 'HOLIDAY',
      miloMood: 'celebration',
      defaultChecklist,
      isAdded: false,
    });
    const holidays = [
      makeHoliday('noel-2026', 'Đêm Giáng sinh (Noel) 2026', '2026-12-24', 3, [
        'Trang trí cây thông và nhà cửa',
        'Chuẩn bị quà Giáng sinh',
        'Lên thực đơn tiệc đêm Noel',
        'Dự trù ngân sách quà tặng',
      ]),
      makeHoliday('giang-sinh-2026', 'Giáng sinh 2026', '2026-12-25', 4, [
        'Lên kế hoạch đi chơi',
        'Chuẩn bị quà cho gia đình',
        'Đặt bàn nhà hàng',
        'Dự trù chi phí ngày lễ',
      ]),
      makeHoliday('giao-thua-duong-lich-2026', 'Giao thừa Dương lịch 2026', '2026-12-31', 10, [
        'Lên kế hoạch đón năm mới',
      ]),
      makeHoliday('tet-duong-2027', 'Tết Dương lịch 2027', '2027-01-01', 11, [
        'Lên mục tiêu tài chính',
      ]),
      makeHoliday('ong-cong-ong-tao-2027', 'Ông Công Ông Táo 2027', '2027-01-30', 40, [
        'Dọn dẹp bàn thờ',
      ]),
      makeHoliday('tet-am-eve-2027', 'Giao thừa Tết Nguyên Đán 2027', '2027-02-05', 46, [
        'Chuẩn bị mâm cỗ cúng Giao thừa',
      ]),
      makeHoliday('tet-am-2027', 'Tết Nguyên Đán 2027', '2027-02-06', 47, [
        'Dọn dẹp và trang trí nhà cửa',
        'Mua vé tàu/xe về quê',
        'Chuẩn bị mâm cỗ Tết',
        'Lên danh sách và chuẩn bị lì xì',
      ]),
      makeHoliday('valentine-2027', 'Valentine 2027', '2027-02-14', 55, [
        'Chọn quà cho người thương',
      ]),
    ];
    eventsHoliday.listUpcoming.mockResolvedValue({
      data: holidays,
      days: 90,
      fromDate: CTX.todayLocal,
    } as never);

    const general = await registry.execute('get_upcoming_holidays', { days: 90 }, CTX);
    const generalContent = JSON.parse(general.content) as {
      totalUpcoming: number;
      remainingCount: number;
      holidays: Array<{ key: string }>;
      featuredChecklist: { holidayKey: string; items: string[] };
    };
    expect(generalContent.totalUpcoming).toBe(8);
    expect(generalContent.holidays.map((holiday) => holiday.key)).toEqual([
      'noel-2026',
      'giang-sinh-2026',
      'giao-thua-duong-lich-2026',
      'tet-duong-2027',
      'ong-cong-ong-tao-2027',
    ]);
    expect(generalContent.remainingCount).toBe(3);
    expect(generalContent.featuredChecklist).toEqual({
      holidayKey: 'noel-2026',
      items: [
        'Trang trí cây thông và nhà cửa',
        'Chuẩn bị quà Giáng sinh',
        'Dự trù ngân sách quà tặng',
      ],
    });
    expect(general.fallbackText).toContain('Ngày lễ sắp tới trong 90 ngày (8 ngày):');
    expect(general.fallbackText).toContain('… và 3 ngày lễ khác.');
    expect(general.fallbackText).not.toContain('Mua vé tàu/xe về quê');
    expect(general.fallbackText.split('\n').length).toBeLessThanOrEqual(10);

    const focused = await registry.execute(
      'get_upcoming_holidays',
      { days: 366, focus: 'Tết Nguyên Đán' },
      CTX,
    );
    const focusedContent = JSON.parse(focused.content) as {
      focusedHolidayKey: string;
      totalUpcoming: number;
      holidays: Array<{ key: string }>;
      featuredChecklist: { holidayKey: string; items: string[] };
    };
    expect(focusedContent.focusedHolidayKey).toBe('tet-am-2027');
    expect(focusedContent.totalUpcoming).toBe(8);
    expect(focusedContent.holidays.map((holiday) => holiday.key)).toEqual(['tet-am-2027']);
    expect(focusedContent.featuredChecklist.holidayKey).toBe('tet-am-2027');
    expect(focused.fallbackText).toContain('Ngày lễ sắp tới: Tết Nguyên Đán 2027');
    expect(focused.fallbackText).toContain('06/02/2027');
    expect(focused.fallbackText).toContain('Gợi ý chuẩn bị cho Tết Nguyên Đán 2027');
    expect(focused.fallbackText).not.toContain('Halloween');
  });

  it('rejects unknown tools with the list of available tools', async () => {
    const { registry } = makeRegistry();
    await expect(registry.execute('delete_everything', {}, CTX)).rejects.toThrow(
      /Công cụ "delete_everything" không tồn tại.*get_spending_summary/,
    );
  });

  it('executes a valid L0 tool and wraps unexpected errors without leaking internals', async () => {
    const { registry, accounts } = makeRegistry();

    const result = await registry.execute('get_account_balances', {}, CTX);
    expect(JSON.parse(result.content)).toEqual({
      accounts: [],
      totalBalance: '0.00',
      liquidBalance: '0.00',
    });
    expect(result.fallbackText).toContain('chưa có tài khoản');
    expect(result.suggestedMood).toBe('encouragement');

    vi.mocked(accounts.list).mockRejectedValueOnce(new Error('secret prisma detail'));
    const rejection = registry.execute('get_account_balances', {}, CTX);
    await expect(rejection).rejects.toThrow(
      'Công cụ get_account_balances không thể xử lý yêu cầu lúc này.',
    );
    await expect(rejection).rejects.not.toThrow(/secret prisma detail/);
  });

  it('logs one PII-free structured line for an unexpected tool error', async () => {
    const { registry, accounts } = makeRegistry();
    const secret = Object.assign(
      new Error('Prisma lỗi trên giao dịch của Nguyễn Văn A số tiền 9000000'),
      { name: 'PrismaClientKnownRequestError', code: 'P2025' },
    );
    vi.mocked(accounts.list).mockRejectedValueOnce(secret);
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      await expect(
        registry.execute(
          'get_account_balances',
          { secretArg: 'mật khẩu ví 9000000' },
          { ...CTX, requestId: 'req_reg_err' },
        ),
      ).rejects.toThrow('Công cụ get_account_balances không thể xử lý yêu cầu lúc này.');
      expect(error).toHaveBeenCalledTimes(1);
      const line = String(error.mock.calls[0]?.[0]);
      expect(line).not.toContain('Nguyễn');
      expect(line).not.toContain('9000000');
      expect(line).not.toContain('mật khẩu');
      expect(line).not.toContain('Prisma lỗi');
      expect(JSON.parse(line)).toEqual({
        event: 'tool_execution_error',
        toolName: 'get_account_balances',
        errorName: 'PrismaClientKnownRequestError',
        errorCode: 'P2025',
        requestId: 'req_reg_err',
      });
    } finally {
      error.mockRestore();
    }
  });
});
