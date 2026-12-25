import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { UiPayload } from '@finmate/contracts';
import type { ToolContext, ToolResult } from './tools/types';
import { ToolRegistryService } from './tool-registry.service';
import type { AssistantLoopEvent } from './assistant-types';
import { RulesAssistantService } from './rules-assistant.service';

const TODAY = '2026-12-23'; // Wednesday
const CTX: ToolContext = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: TODAY,
  now: new Date(2026, 11, 23, 10, 0, 0),
};

function stripDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

interface FakeOptions {
  failTools?: string[];
  failWith?: unknown;
  uiPayloadsByTool?: Record<string, UiPayload>;
}

function makeFakeRegistry(options: FakeOptions = {}) {
  const calls: Array<{ name: string; args: unknown }> = [];
  const registry = {
    get: (name: string) => ({ name, statusMessage: `status:${name}` }),
    execute: async (name: string, args: unknown): Promise<ToolResult> => {
      calls.push({ name, args });
      if (options.failTools?.includes(name)) {
        throw options.failWith ?? new Error(`tool ${name} failed`);
      }
      if (name === 'propose_transactions') {
        const { items } = args as { items: Array<{ amount: number; transactionDate: string }> };
        return {
          content: '{}',
          fallbackText: `batch fallback ${items.length}`,
          suggestedMood: 'saving',
          proposals: items.map((item) => ({
            actionType: 'create_transaction' as const,
            summaryVi: `Chi ${item.amount}`,
            payload: {
              type: 'EXPENSE' as const,
              amount: String(item.amount),
              categoryId: 'cat-1',
              accountId: 'acc-1',
              transactionDate: item.transactionDate,
              description: 'Khoản chi',
            },
          })),
        };
      }
      if (name === 'propose_event') {
        const { title, date, category, estimatedCost } = args as {
          title: string;
          date: string;
          category?:
            | 'BIRTHDAY'
            | 'ANNIVERSARY'
            | 'TRAVEL'
            | 'APPOINTMENT'
            | 'DEADLINE'
            | 'HOLIDAY'
            | 'PERSONAL'
            | 'OTHER';
          estimatedCost?: string;
        };
        return {
          content: '{}',
          fallbackText: `Mình kiểm tra chưa thấy ${title}. Bạn có muốn mình thêm vào Lịch & Sự kiện không?`,
          suggestedMood: 'love',
          proposal: {
            actionType: 'create_event' as const,
            summaryVi: `Thêm sự kiện “${title}”`,
            payload: {
              title,
              date,
              category: category ?? 'OTHER',
              estimatedCost: estimatedCost ?? '0.00',
            },
          },
        };
      }
      if (name === 'propose_transaction') {
        const { amount, description, transactionDate } = args as {
          amount: number;
          description?: string | null;
          transactionDate: string;
        };
        return {
          content: '{}',
          fallbackText: 'proposal fallback',
          suggestedMood: 'saving',
          proposal: {
            actionType: 'create_transaction' as const,
            summaryVi: `Chi ${amount} — ${description ?? 'Khoản chi'} (${transactionDate})`,
            payload: {
              type: 'EXPENSE' as const,
              amount: String(amount),
              categoryId: 'cat-1',
              accountId: 'acc-1',
              transactionDate,
              description: description ?? 'Khoản chi',
            },
          },
        };
      }
      const uiPayload = options.uiPayloadsByTool?.[name];
      return {
        content: JSON.stringify({ tool: name }),
        fallbackText: `fallback:${name}`,
        suggestedMood: 'happy',
        ...(uiPayload ? { uiPayload } : {}),
      };
    },
  };
  return { registry: registry as unknown as ToolRegistryService, calls };
}

async function runRules(message: string, options: FakeOptions = {}, ctx: ToolContext = CTX) {
  const fake = makeFakeRegistry(options);
  const service = new RulesAssistantService(fake.registry);
  const events: AssistantLoopEvent[] = [];
  for await (const event of service.respond({ message, ctx })) {
    events.push(event);
  }
  const answerEvent = events.find((event) => event.type === 'answer');
  if (!answerEvent || answerEvent.type !== 'answer') {
    throw new Error('rules assistant did not produce an answer');
  }
  return { outcome: answerEvent.outcome, events, calls: fake.calls };
}

describe('RulesAssistantService (zero-cost fallback without LLM)', () => {
  it('proposes every item of a multi-item message instead of summarising the day', async () => {
    const run = await runRules('hôm nay tôi ăn trưa 30k, uống nước 35k, mua rau hết 23k');
    expect(run.calls).toEqual([
      {
        name: 'propose_transactions',
        args: {
          items: [
            expect.objectContaining({
              amount: 30000,
              transactionDate: TODAY,
              description: 'Ăn trưa',
            }),
            expect.objectContaining({
              amount: 35000,
              transactionDate: TODAY,
              description: 'Uống nước',
            }),
            expect.objectContaining({
              amount: 23000,
              transactionDate: TODAY,
              description: 'Mua rau',
            }),
          ],
        },
      },
    ]);
    expect(run.outcome).toMatchObject({ toolsUsed: ['propose_transactions'], mood: 'saving' });
    expect(run.outcome.proposals).toHaveLength(3);
  });

  it('uses get_spending_summary for today, this week, N days ago, and last N days', async () => {
    const today = await runRules('Hôm nay tiêu bao nhiêu?');
    expect(today.calls).toEqual([
      { name: 'get_spending_summary', args: { fromDate: TODAY, toDate: TODAY } },
    ]);
    expect(today.outcome).toMatchObject({
      provider: 'rules',
      model: null,
      iterations: 0,
      toolsUsed: ['get_spending_summary'],
      text: 'fallback:get_spending_summary',
    });
    expect(today.events[0]).toEqual({ type: 'status', message: 'status:get_spending_summary' });

    const week = await runRules('Tổng chi tiêu tuần này');
    expect(week.calls).toEqual([
      {
        name: 'get_spending_summary',
        args: { fromDate: '2026-12-21', toDate: TODAY },
      },
    ]);

    const threeDaysAgo = await runRules('3 ngày trước tiêu gì?');
    expect(threeDaysAgo.calls).toEqual([
      {
        name: 'get_spending_summary',
        args: { fromDate: '2026-12-20', toDate: '2026-12-20' },
      },
      {
        name: 'get_transactions',
        args: { fromDate: '2026-12-20', toDate: '2026-12-20', limit: 5 },
      },
    ]);
    expect(threeDaysAgo.outcome.toolsUsed).toEqual(['get_spending_summary', 'get_transactions']);
    expect(threeDaysAgo.outcome.text).toBe(
      'fallback:get_spending_summary\n\nfallback:get_transactions',
    );

    const lastThreeDays = await runRules('3 ngày qua tôi chi bao nhiêu?');
    expect(lastThreeDays.calls).toEqual([
      {
        name: 'get_spending_summary',
        args: { fromDate: '2026-12-21', toDate: TODAY },
      },
    ]);
  });

  it('routes specific-amount lookup questions to get_transactions with exact bounds and never proposes a transaction', async () => {
    const monthly = await runRules('Tháng này 1 triệu tôi dùng cho việc gì?');
    expect(monthly.calls).toEqual([
      {
        name: 'get_transactions',
        args: {
          fromDate: '2026-12-01',
          toDate: TODAY,
          minAmount: 1_000_000,
          maxAmount: 1_000_000,
          limit: 5,
        },
      },
    ]);
    expect(monthly.outcome).toMatchObject({
      provider: 'rules',
      toolsUsed: ['get_transactions'],
      text: 'fallback:get_transactions',
    });
    expect(monthly.outcome.proposal).toBeUndefined();

    const noDate = await runRules('1 triệu dùng để làm gì?');
    expect(noDate.calls).toEqual([
      {
        name: 'get_transactions',
        args: { minAmount: 1_000_000, maxAmount: 1_000_000, limit: 5 },
      },
    ]);
    expect(noDate.outcome.proposal).toBeUndefined();

    const yesterday = await runRules('Hôm qua 1 triệu tôi dùng vào việc gì?');
    expect(yesterday.calls).toEqual([
      {
        name: 'get_transactions',
        args: {
          fromDate: '2026-12-22',
          toDate: '2026-12-22',
          minAmount: 1_000_000,
          maxAmount: 1_000_000,
          limit: 5,
        },
      },
    ]);
  });

  it('treats plain "tháng trước" as a period lookup and "so sánh ... tháng trước" as compare_periods', async () => {
    const previousMonth = await runRules('chi tiêu tháng trước');
    expect(previousMonth.calls).toEqual([
      {
        name: 'get_spending_summary',
        args: { fromDate: '2026-11-01', toDate: '2026-11-30' },
      },
    ]);
    expect(previousMonth.outcome.toolsUsed).toEqual(['get_spending_summary']);

    const comparison = await runRules('So sánh với tháng trước');
    expect(comparison.calls).toEqual([
      {
        name: 'compare_periods',
        args: {
          periodAFrom: '2026-12-01',
          periodATo: TODAY,
          periodBFrom: '2026-11-01',
          periodBTo: '2026-11-23',
        },
      },
    ]);
    expect(comparison.outcome.toolsUsed).toEqual(['compare_periods']);
  });

  it('routes balance, budget, events, goals, shopping, and estimate questions to L0 tools', async () => {
    expect((await runRules('Số dư tài khoản')).calls).toEqual([
      { name: 'get_account_balances', args: {} },
    ]);

    expect((await runRules('Ngân sách tháng này')).calls).toEqual([
      { name: 'get_budget_status', args: { month: '2026-12' } },
    ]);
    expect((await runRules('Hạn mức hôm nay còn bao nhiêu?')).calls).toEqual([
      { name: 'get_daily_budget_status', args: {} },
    ]);
    expect((await runRules('Mỗi ngày tôi được tiêu bao nhiêu?')).calls).toEqual([
      { name: 'get_daily_budget_status', args: {} },
    ]);

    expect((await runRules('Sự kiện sắp tới')).calls).toEqual([
      { name: 'get_upcoming_events', args: { days: 30 } },
    ]);
    expect((await runRules('3 ngày nữa có sự kiện gì')).calls).toEqual([
      { name: 'get_upcoming_events', args: { days: 3 } },
    ]);

    const holidays = await runRules('Sắp tới có ngày lễ gì không?');
    expect(holidays.calls).toEqual([{ name: 'get_upcoming_holidays', args: { days: 90 } }]);
    expect(holidays.outcome.toolsUsed).toEqual(['get_upcoming_holidays']);

    const tetMoney = await runRules('Tết này cần chuẩn bị bao nhiêu tiền?');
    expect(tetMoney.calls).toEqual([
      {
        name: 'get_upcoming_holidays',
        args: { days: 366, focus: 'Tết Nguyên Đán' },
      },
      { name: 'get_account_balances', args: {} },
    ]);
    expect(tetMoney.outcome.toolsUsed).toEqual(['get_upcoming_holidays', 'get_account_balances']);

    const noel = await runRules('Noel sắp đến rồi, nên lên kế hoạch gì?');
    expect(noel.calls).toEqual([
      {
        name: 'get_upcoming_holidays',
        args: { days: 366, focus: 'Noel' },
      },
    ]);

    const generalMoney = await runRules('Sắp tới có lễ gì cần chuẩn bị tiền?');
    expect(generalMoney.calls).toEqual([{ name: 'get_upcoming_holidays', args: { days: 90 } }]);

    expect((await runRules('Mục tiêu tiết kiệm của tôi')).calls).toEqual([
      { name: 'get_savings_goals', args: {} },
    ]);
    expect((await runRules('Mục tiêu năm 2026')).calls).toEqual([
      { name: 'get_annual_goals', args: { year: 2026 } },
    ]);

    expect((await runRules('Danh sách mua sắm ưu tiên cao')).calls).toEqual([
      { name: 'get_shopping_list', args: { priority: 'HIGH' } },
    ]);

    const estimate = await runRules('Nếu mua 5 triệu có ảnh hưởng ngân sách không?');
    expect(estimate.calls).toHaveLength(1);
    expect(estimate.calls[0]?.name).toBe('estimate_purchase_impact');
    expect(estimate.calls[0]?.args).toMatchObject({ amount: 5_000_000 });
    expect(estimate.outcome.toolsUsed).toEqual(['estimate_purchase_impact']);

    // A what-if amount runs the baseline forecast and is never captured as a transaction.
    const whatIf = await runRules(
      'Nếu tăng thu nhập 2 triệu từ tháng 4 thì cuối năm còn bao nhiêu?',
    );
    expect(whatIf.calls).toEqual([{ name: 'simulate_forecast', args: {} }]);
    expect(whatIf.outcome.toolsUsed).toEqual(['simulate_forecast']);
    expect(whatIf.outcome.text).toContain('chưa tính được tình huống "nếu…"');
    expect(whatIf.outcome.text).toContain('fallback:simulate_forecast');

    expect((await runRules('Mô phỏng nếu lương giảm một nửa')).outcome.text).toContain(
      'đây là dự báo cơ bản',
    );

    const baseline = await runRules('du bao so du 6 thang toi');
    expect(baseline.outcome.toolsUsed).toEqual(['simulate_forecast']);
    expect(baseline.outcome.text).toBe('fallback:simulate_forecast');
  });

  it('collects every ui_payload from a multi-tool rules answer in call order', async () => {
    const holidayUi: UiPayload = {
      summary_card: {
        title: 'Sắp tới có Tết Nguyên Đán',
        fromDate: TODAY,
        toDate: '2027-02-06',
      },
    };
    const balancesUi: UiPayload = {
      chart_data: {
        type: 'pie',
        title: 'Phân bổ số dư tài khoản',
        data: [{ label: 'Ví tiền mặt', value: 1000000 }],
      },
    };
    const result = await runRules('Tết này cần chuẩn bị bao nhiêu tiền?', {
      uiPayloadsByTool: {
        get_upcoming_holidays: holidayUi,
        get_account_balances: balancesUi,
      },
    });
    expect(result.outcome.uiPayloads).toEqual([holidayUi, balancesUi]);
  });

  it('captures a single transaction through L2 propose_transaction and never summarizes it as a lookup', async () => {
    const coffee = await runRules('cà phê 30 nghìn');
    expect(coffee.calls).toEqual([
      {
        name: 'propose_transaction',
        args: {
          type: 'EXPENSE',
          amount: 30000,
          transactionDate: TODAY,
          description: 'Cà phê',
          categoryName: 'Food',
        },
      },
    ]);
    expect(coffee.outcome).toMatchObject({
      provider: 'rules',
      mood: 'saving',
      toolsUsed: ['propose_transaction'],
    });
    expect(coffee.outcome.proposal?.payload).toMatchObject({
      type: 'EXPENSE',
      amount: '30000',
      transactionDate: TODAY,
    });
    expect(coffee.outcome.text).toContain('30.000đ');

    const yesterday = await runRules('hôm qua ăn lẩu hết 450k');
    expect(yesterday.calls).toEqual([
      {
        name: 'propose_transaction',
        args: expect.objectContaining({
          type: 'EXPENSE',
          amount: 450000,
          transactionDate: '2026-12-22',
          categoryName: 'Food',
        }),
      },
    ]);
    expect(yesterday.outcome.mood).toBe('saving');
    expect(yesterday.outcome.proposal?.payload).toMatchObject({ amount: '450000' });
  });

  it('fails gracefully when propose_transaction cannot resolve an account/category', async () => {
    const failed = await runRules('cà phê 30 nghìn', { failTools: ['propose_transaction'] });
    expect(failed.calls).toHaveLength(1);
    expect(failed.outcome.proposal).toBeUndefined();
    expect(failed.outcome.toolsUsed).toEqual([]);
    expect(failed.outcome.mood).toBe('thinking');
    expect(failed.outcome.text).toContain('chưa thể tạo đề xuất');
    expect(failed.outcome.text).toContain('30.000đ');
  });

  it('greets without tools and leaves a vague report request as chitchat', async () => {
    const greeting = await runRules('xin chào');
    expect(greeting.calls).toEqual([]);
    expect(greeting.outcome).toMatchObject({
      provider: 'rules',
      mood: 'welcome',
      toolsUsed: [],
    });
    expect(greeting.outcome.text).toContain('cà phê 30 nghìn');

    const vague = await runRules('tôi muốn xem báo cáo tháng này');
    expect(vague.calls).toEqual([]);
    expect(vague.outcome.proposal).toBeUndefined();
    expect(vague.outcome.mood).toBe('thinking');
  });

  it('answers shopping questions with the read-only shopping tools', async () => {
    expect((await runRules('Tổng quan mua sắm')).calls).toEqual([
      { name: 'get_shopping_summary', args: {} },
    ]);
    expect((await runRules('Món nào quá hạn chưa mua?')).calls).toEqual([
      { name: 'get_shopping_list', args: { overdue: true } },
    ]);
    expect((await runRules('Cần mua gì trong 7 ngày tới?')).calls).toEqual([
      { name: 'get_shopping_list', args: { dueWithinDays: 7 } },
    ]);
    // "đã mua gì" asks about past spending, not the shopping list.
    expect((await runRules('Hôm qua tôi đã mua gì?')).calls.map((call) => call.name)).toEqual([
      'get_spending_summary',
      'get_transactions',
    ]);
  });

  it('answers recurring questions with L0 tools only, using the tool text verbatim', async () => {
    const due = await runRules('Khoản nào sắp đến hạn?');
    expect(due.calls).toEqual([
      { name: 'get_upcoming_recurring_occurrences', args: { days: 30 } },
      { name: 'get_upcoming_events', args: { days: 30 } },
    ]);
    expect(due.outcome).toMatchObject({
      toolsUsed: ['get_upcoming_recurring_occurrences', 'get_upcoming_events'],
      text: 'fallback:get_upcoming_recurring_occurrences\n\nfallback:get_upcoming_events',
    });
    expect(due.outcome.proposal).toBeUndefined();

    expect((await runRules('Định kỳ tuần này có gì?')).calls).toEqual([
      { name: 'get_upcoming_recurring_occurrences', args: { days: 7 } },
    ]);
    expect((await runRules('Có quy tắc nào đang tạm dừng?')).calls).toEqual([
      { name: 'get_recurring_rules', args: { status: 'PAUSED' } },
    ]);
    // "mỗi tháng tôi" normalizes like "tháng tới" but asks for the monthly burden.
    expect((await runRules('Mỗi tháng tôi có bao nhiêu khoản cố định?')).calls).toEqual([
      { name: 'get_recurring_burden', args: {} },
    ]);
    expect((await runRules('Tôi có những khoản định kỳ nào?')).calls).toEqual([
      { name: 'get_recurring_rules', args: {} },
    ]);
    // "hàng tháng" alone stays a budget question.
    expect((await runRules('Ngân sách hàng tháng')).calls.map((call) => call.name)).toEqual([
      'get_budget_status',
    ]);
  });

  it('falls through without numbers of its own when a recurring tool fails', async () => {
    const failed = await runRules('Tôi có những khoản định kỳ nào?', {
      failTools: ['get_recurring_rules'],
    });
    expect(failed.calls.map((call) => call.name)).toEqual(['get_recurring_rules']);
    expect(failed.outcome.toolsUsed).toEqual([]);
    expect(failed.outcome.text).not.toContain('fallback:');
  });

  it('never claims to have recorded an amount from a question it did not capture', async () => {
    const quiz = await runRules('Đội nào vô địch World Cup 2022?');
    expect(quiz.calls).toEqual([]);
    expect(quiz.outcome.proposal).toBeUndefined();
    expect(quiz.outcome.text).not.toContain('ghi nhận');
  });

  it('turns calendar requests into an event draft, never an expense proposal', async () => {
    const run = await runRules('nhắc mình đóng tiền điện 500k ngày 5');
    expect(run.calls).toEqual([
      { name: 'propose_event_draft', args: { text: 'nhắc mình đóng tiền điện 500k ngày 5' } },
    ]);
    expect(run.outcome).toMatchObject({
      toolsUsed: ['propose_event_draft'],
      text: 'fallback:propose_event_draft',
    });
    expect(run.outcome.proposal).toBeUndefined();
  });

  it('answers "báo cáo tài chính" with get_financial_overview, never a capture', async () => {
    const run = await runRules('báo cáo tài chính');
    expect(run.calls).toEqual([{ name: 'get_financial_overview', args: {} }]);
    expect(run.outcome).toMatchObject({
      toolsUsed: ['get_financial_overview'],
      text: 'fallback:get_financial_overview',
    });
    expect(run.outcome.proposal).toBeUndefined();

    const monthly = await runRules('tình hình tài chính tháng 11');
    expect(monthly.calls).toEqual([{ name: 'get_financial_overview', args: { month: '2026-11' } }]);
  });

  it('proposes a dated event declaration through L2 propose_event', async () => {
    const run = await runRules('sinh nhật người yêu vào ngày 18 tháng 6 2027');
    expect(run.calls).toEqual([
      {
        name: 'propose_event',
        args: {
          title: 'Sinh nhật người yêu',
          date: '2027-06-18',
          category: 'BIRTHDAY',
          estimatedCost: '0.00',
        },
      },
    ]);
    expect(run.outcome.mood).toBe('love');
    expect(run.outcome.toolsUsed).toEqual(['propose_event']);
  });

  it.each([
    ['Xóa giao dịch 45k hôm qua', 'Giao dịch'],
    ['Sửa khoản phở hôm qua thành 50k', 'Giao dịch'],
    ['Chuyển 2 triệu từ Vietcombank sang MoMo', 'Tài khoản / Giao dịch'],
    ['Nạp 1 triệu vào quỹ du lịch', 'Mục tiêu'],
    ['Hoàn tiền 200k từ Shopee', 'Giao dịch'],
  ] as const)(
    'answers unsupported write "%s" with Vietnamese guidance and no tool/proposal',
    async (phrase, page) => {
      for (const variant of [phrase, stripDiacritics(phrase)]) {
        const run = await runRules(variant);
        expect(run.calls, variant).toEqual([]);
        expect(run.outcome, variant).toMatchObject({
          provider: 'rules',
          model: null,
          iterations: 0,
          toolsUsed: [],
          mood: 'thinking',
        });
        expect(run.outcome.proposal, variant).toBeUndefined();
        expect(run.outcome.proposals, variant).toBeUndefined();
        expect(run.outcome.text, variant).toContain(page);
        expect(
          run.events.filter((event) => event.type === 'status'),
          variant,
        ).toEqual([]);
      }
    },
  );

  it('still proposes valid expense captures that resemble unsupported writes', async () => {
    for (const phrase of [
      'sửa xe máy 200k',
      'phí chuyển phát nhanh 35k',
      'nạp điện thoại 100k',
      'mua đồ sửa nhà 500k',
      'tiền chuyển phát nhanh 30k',
      'nạp tiền điện thoại 100k',
    ]) {
      for (const variant of [phrase, stripDiacritics(phrase)]) {
        const run = await runRules(variant);
        expect(
          run.calls.map((call) => call.name),
          variant,
        ).toEqual(['propose_transaction']);
        expect(run.outcome.proposal, variant).toBeDefined();
        expect(run.outcome.mood, variant).toBe('saving');
      }
    }
  });

  it('logs tool call failures as one PII-free structured line with requestId', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      const failure = Object.assign(
        new Error('Prisma lỗi trên giao dịch của Nguyễn Văn A số tiền 9000000'),
        { name: 'PrismaClientKnownRequestError', code: 'P2025' },
      );
      const run = await runRules(
        'Hôm nay tiêu bao nhiêu?',
        { failTools: ['get_spending_summary'], failWith: failure },
        { ...CTX, requestId: 'req_rules_err' },
      );
      expect(run.outcome.toolsUsed).toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0]?.[0]);
      expect(line).not.toContain('Nguyễn');
      expect(line).not.toContain('9000000');
      expect(line).not.toContain('Prisma lỗi');
      expect(JSON.parse(line)).toEqual({
        event: 'tool_execution_error',
        toolName: 'get_spending_summary',
        errorName: 'PrismaClientKnownRequestError',
        errorCode: 'P2025',
        requestId: 'req_rules_err',
      });
    } finally {
      warn.mockRestore();
    }
  });
});
