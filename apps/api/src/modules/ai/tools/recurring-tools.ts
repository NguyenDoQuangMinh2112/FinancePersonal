import { z } from 'zod';
import type { RecurringFrequency, RecurringRuleDto } from '@finmate/contracts';
import { addDaysToDateOnly } from '../../../common/date';
import { centsToMoney, percentOneDecimal, toCents } from '../../../common/money';
import {
  isRuleLive,
  monthlyEquivalentCents,
  summarizeRecurringBurden,
  upcomingOccurrenceDates,
} from '../../../domain/assistant/recurring-insights';
import type { RecurringTransactionsService } from '../../recurring-transactions/recurring-transactions.service';
import { formatDateVi, formatPercentValue, formatVndMoney } from './format';
import { defineTool, type AnyToolDefinition } from './types';

export interface RecurringToolDeps {
  recurring: Pick<RecurringTransactionsService, 'list'>;
}

const MANAGE_PATH = '/settings?tab=recurring';
const MANAGE_HINT = `Tạo, sửa, tạm dừng hay tiếp tục khoản định kỳ tại Cài đặt → Giao dịch định kỳ (${MANAGE_PATH}).`;
const READ_ONLY_NOTE = `Chỉ đọc: Milo không tạo/sửa/tạm dừng quy tắc; người dùng tự làm tại ${MANAGE_PATH}.`;
const MAX_LISTED_RULES = 30;
const MAX_LISTED_OCCURRENCES = 30;

const FREQUENCY_UNIT: Record<RecurringFrequency, string> = {
  DAILY: 'ngày',
  WEEKLY: 'tuần',
  MONTHLY: 'tháng',
  YEARLY: 'năm',
};

function frequencyLabel(rule: Pick<RecurringRuleDto, 'frequency' | 'interval'>): string {
  const unit = FREQUENCY_UNIT[rule.frequency];
  return rule.interval > 1 ? `mỗi ${rule.interval} ${unit}` : `hằng ${unit}`;
}

function ruleStatus(rule: RecurringRuleDto): 'ACTIVE' | 'PAUSED' | 'ENDED' {
  if (rule.endDate !== null && rule.nextOccurrenceDate > rule.endDate) return 'ENDED';
  return rule.isActive ? 'ACTIVE' : 'PAUSED';
}

const typeSchema = z
  .enum(['INCOME', 'EXPENSE'])
  .optional()
  .describe('Chỉ lấy khoản thu (INCOME) hoặc khoản chi (EXPENSE); bỏ trống để lấy cả hai.');

// ---------------------------------------------------------------------------
// get_recurring_rules
// ---------------------------------------------------------------------------

const STATUS_HEADER = {
  ACTIVE: 'Các khoản định kỳ đang chạy',
  PAUSED: 'Các khoản định kỳ đang tạm dừng',
  ALL: 'Tất cả quy tắc định kỳ',
} as const;

const STATUS_EMPTY = {
  ACTIVE: 'Bạn chưa có khoản định kỳ nào đang chạy.',
  PAUSED: 'Không có khoản định kỳ nào đang tạm dừng.',
  ALL: 'Bạn chưa có quy tắc giao dịch định kỳ nào.',
} as const;

function createGetRecurringRulesTool(deps: RecurringToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_recurring_rules',
    description:
      'Lấy các quy tắc giao dịch định kỳ (khoản cố định, đăng ký/thuê bao, lương, trả góp...) kèm số tiền, tần suất, lần tới, ngày kết thúc, trạng thái (ACTIVE đang chạy / PAUSED tạm dừng / ENDED đã kết thúc) và quy đổi trung bình mỗi tháng. Chỉ đọc. Dùng khi người dùng hỏi có những khoản định kỳ/đăng ký nào, khoản nào đang tạm dừng.',
    inputSchema: z.object({
      status: z
        .enum(['ACTIVE', 'PAUSED', 'ALL'])
        .optional()
        .describe(
          'ACTIVE (mặc định): đang chạy; PAUSED: đang tạm dừng; ALL: tất cả kể cả đã kết thúc.',
        ),
      type: typeSchema,
    }),
    level: 'L0',
    statusMessage: 'Milo đang xem các khoản định kỳ...',
    async execute(args, ctx) {
      const status = args.status ?? 'ACTIVE';
      const { data } = await deps.recurring.list(ctx.userId, {
        includeInactive: status !== 'ACTIVE',
        ...(args.type ? { type: args.type } : {}),
      });
      const matching = data.filter((rule) => status === 'ALL' || ruleStatus(rule) === status);
      const shown = matching.slice(0, MAX_LISTED_RULES).map((rule) => ({
        description: rule.description,
        type: rule.type,
        amount: rule.amount,
        frequency: frequencyLabel(rule),
        status: ruleStatus(rule),
        nextOccurrenceDate: ruleStatus(rule) === 'ACTIVE' ? rule.nextOccurrenceDate : null,
        endDate: rule.endDate,
        categoryName: rule.category.name,
        accountName: rule.account.name,
        monthlyEquivalent: isRuleLive(rule)
          ? centsToMoney(
              monthlyEquivalentCents(toCents(rule.amount), rule.frequency, rule.interval),
            )
          : null,
      }));
      const remaining = matching.length - shown.length;

      const content = JSON.stringify({
        status,
        type: args.type ?? null,
        total: matching.length,
        note: `${READ_ONLY_NOTE} monthlyEquivalent là ước tính quy đổi trung bình mỗi tháng.`,
        rules: shown,
        ...(remaining > 0 ? { remainingCount: remaining } : {}),
      });

      if (shown.length === 0) {
        return {
          content,
          fallbackText: `${STATUS_EMPTY[status]} ${MANAGE_HINT}`,
          suggestedMood: 'encouragement',
        };
      }

      const lines = shown.map((rule) => {
        const when =
          rule.status === 'ACTIVE'
            ? `, lần tới ${formatDateVi(rule.nextOccurrenceDate ?? '')}`
            : rule.status === 'PAUSED'
              ? ' (tạm dừng)'
              : ' (đã kết thúc)';
        return `• ${rule.description} — ${rule.type === 'INCOME' ? 'thu' : 'chi'} ${formatVndMoney(rule.amount)} ${rule.frequency}${when}`;
      });
      const fallbackText = [
        `${STATUS_HEADER[status]} (${matching.length}):`,
        ...lines,
        ...(remaining > 0 ? [`… và ${remaining} khoản khác.`] : []),
        MANAGE_HINT,
      ].join('\n');

      return { content, fallbackText, suggestedMood: 'reminder' };
    },
  });
}

// ---------------------------------------------------------------------------
// get_upcoming_recurring_occurrences
// ---------------------------------------------------------------------------

function createGetUpcomingRecurringOccurrencesTool(deps: RecurringToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_upcoming_recurring_occurrences',
    description:
      'Liệt kê các lần giao dịch định kỳ sắp đến hạn trong N ngày tới (mặc định 30, tối đa 90) theo lịch của từng quy tắc đang chạy, kèm tổng chi/thu dự kiến. Ngày do hệ thống tính, KHÔNG tự đoán. Chỉ đọc. Dùng khi người dùng hỏi khoản nào sắp đến hạn/sắp bị trừ tiền.',
    inputSchema: z.object({
      days: z
        .number()
        .int()
        .min(1)
        .max(90)
        .optional()
        .describe('Số ngày tới cần xem (mặc định 30, tối đa 90).'),
      type: typeSchema,
    }),
    level: 'L0',
    statusMessage: 'Milo đang xem các khoản định kỳ sắp đến hạn...',
    async execute(args, ctx) {
      const days = args.days ?? 30;
      const toDate = addDaysToDateOnly(ctx.todayLocal, days);
      const { data } = await deps.recurring.list(ctx.userId, {
        ...(args.type ? { type: args.type } : {}),
      });
      const occurrences = data
        .filter(isRuleLive)
        .flatMap((rule) =>
          upcomingOccurrenceDates(rule, ctx.todayLocal, toDate).map((date) => ({ date, rule })),
        )
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) || a.rule.description.localeCompare(b.rule.description),
        );

      let expenseCents = 0n;
      let incomeCents = 0n;
      for (const { rule } of occurrences) {
        if (rule.type === 'INCOME') incomeCents += toCents(rule.amount);
        else expenseCents += toCents(rule.amount);
      }
      const shown = occurrences.slice(0, MAX_LISTED_OCCURRENCES).map(({ date, rule }) => ({
        date,
        description: rule.description,
        type: rule.type,
        amount: rule.amount,
        frequency: frequencyLabel(rule),
        categoryName: rule.category.name,
        accountName: rule.account.name,
      }));
      const remaining = occurrences.length - shown.length;

      const content = JSON.stringify({
        days,
        fromDate: ctx.todayLocal,
        toDate,
        totalOccurrences: occurrences.length,
        expenseTotal: centsToMoney(expenseCents),
        incomeTotal: centsToMoney(incomeCents),
        note: `Lịch dự kiến từ các quy tắc đang chạy, chưa phải giao dịch thật. ${READ_ONLY_NOTE}`,
        occurrences: shown,
        ...(remaining > 0 ? { remainingCount: remaining } : {}),
      });

      if (shown.length === 0) {
        return {
          content,
          fallbackText: `Trong ${days} ngày tới không có khoản định kỳ nào đến hạn. ${MANAGE_HINT}`,
          suggestedMood: 'encouragement',
        };
      }

      const totals = [
        ...(expenseCents > 0n ? [`chi ${formatVndMoney(centsToMoney(expenseCents))}`] : []),
        ...(incomeCents > 0n ? [`thu ${formatVndMoney(centsToMoney(incomeCents))}`] : []),
      ].join(', ');
      const fallbackText = [
        `Khoản định kỳ đến hạn trong ${days} ngày tới (${totals}):`,
        ...shown.map(
          (item) =>
            `• ${formatDateVi(item.date)} — ${item.description}: ${item.type === 'INCOME' ? 'thu' : 'chi'} ${formatVndMoney(item.amount)}`,
        ),
        ...(remaining > 0 ? [`… và ${remaining} lần khác.`] : []),
        MANAGE_HINT,
      ].join('\n');

      return { content, fallbackText, suggestedMood: 'reminder' };
    },
  });
}

// ---------------------------------------------------------------------------
// get_recurring_burden
// ---------------------------------------------------------------------------

const MAX_BURDEN_LINES = 5;

function createGetRecurringBurdenTool(deps: RecurringToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_recurring_burden',
    description:
      'Tính tổng chi phí định kỳ quy đổi trung bình mỗi tháng (ngày ×365/12, tuần ×52/12, năm ÷12, chia cho chu kỳ) theo từng tần suất, so với thu nhập định kỳ, và cảnh báo nếu chi định kỳ vượt thu định kỳ. Số liệu ước tính do hệ thống tính. Chỉ đọc. Dùng khi người dùng hỏi mỗi tháng có bao nhiêu khoản cố định, tổng tiền đăng ký/thuê bao.',
    inputSchema: z.object({}),
    level: 'L0',
    statusMessage: 'Milo đang tính chi phí định kỳ mỗi tháng...',
    async execute(_args, ctx) {
      const { data } = await deps.recurring.list(ctx.userId, {});
      const burden = summarizeRecurringBurden(data);
      const expenseLines = burden.lines.filter((line) => line.rule.type === 'EXPENSE');
      const incomeCount = burden.lines.length - expenseLines.length;
      const exceedsIncome =
        burden.incomeMonthlyCents > 0n && burden.expenseMonthlyCents > burden.incomeMonthlyCents;
      const shareOfIncome =
        burden.incomeMonthlyCents > 0n
          ? percentOneDecimal(burden.expenseMonthlyCents, burden.incomeMonthlyCents)
          : null;

      const content = JSON.stringify({
        note: `Ước tính trung bình mỗi tháng từ các quy tắc đang chạy, không phải giao dịch thật. ${READ_ONLY_NOTE}`,
        monthlyExpense: centsToMoney(burden.expenseMonthlyCents),
        monthlyIncome: centsToMoney(burden.incomeMonthlyCents),
        monthlyNet: centsToMoney(burden.incomeMonthlyCents - burden.expenseMonthlyCents),
        expenseShareOfIncomePercent: shareOfIncome,
        expenseCount: expenseLines.length,
        incomeCount,
        expenseByFrequency: Object.fromEntries(
          Object.entries(burden.expenseByFrequency).map(([frequency, value]) => [
            frequency,
            { count: value.count, monthlyEquivalent: centsToMoney(value.monthlyCents) },
          ]),
        ),
        ...(exceedsIncome ? { warning: 'Chi định kỳ mỗi tháng vượt thu nhập định kỳ.' } : {}),
        topExpenses: expenseLines.slice(0, 10).map((line) => ({
          description: line.rule.description,
          amount: line.rule.amount,
          frequency: frequencyLabel(line.rule),
          monthlyEquivalent: centsToMoney(line.monthlyCents),
        })),
      });

      if (expenseLines.length === 0) {
        return {
          content,
          fallbackText: `Bạn chưa có khoản chi định kỳ nào đang chạy nên chưa có chi phí cố định hằng tháng. ${MANAGE_HINT}`,
          suggestedMood: 'encouragement',
        };
      }

      const income =
        shareOfIncome !== null
          ? ` Thu định kỳ khoảng ${formatVndMoney(centsToMoney(burden.incomeMonthlyCents))}/tháng, chi định kỳ bằng ${formatPercentValue(shareOfIncome)} thu.`
          : ' Bạn chưa có khoản thu định kỳ để so sánh.';
      const fallbackText = [
        `Ước tính mỗi tháng bạn có ${expenseLines.length} khoản chi định kỳ, tổng khoảng ${formatVndMoney(centsToMoney(burden.expenseMonthlyCents))}/tháng.${income}`,
        ...expenseLines
          .slice(0, MAX_BURDEN_LINES)
          .map(
            (line) =>
              `• ${line.rule.description} — ${formatVndMoney(centsToMoney(line.monthlyCents))}/tháng (${formatVndMoney(line.rule.amount)} ${frequencyLabel(line.rule)})`,
          ),
        ...(expenseLines.length > MAX_BURDEN_LINES
          ? [`… và ${expenseLines.length - MAX_BURDEN_LINES} khoản khác.`]
          : []),
        ...(exceedsIncome ? ['Lưu ý: chi định kỳ đang vượt thu nhập định kỳ mỗi tháng.'] : []),
        MANAGE_HINT,
      ].join('\n');

      return { content, fallbackText, suggestedMood: exceedsIncome ? 'warning' : 'thinking' };
    },
  });
}

export function createRecurringTools(deps: RecurringToolDeps): AnyToolDefinition[] {
  return [
    createGetRecurringRulesTool(deps),
    createGetUpcomingRecurringOccurrencesTool(deps),
    createGetRecurringBurdenTool(deps),
  ];
}
