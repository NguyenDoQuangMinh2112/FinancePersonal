import { z } from 'zod';
import {
  dateOnlySchema,
  forecastSimulateSchema,
  MAX_PAGE_SIZE,
  monthSchema,
  type BudgetProgress,
} from '@finmate/contracts';
import { addDaysToDateOnly, localDateOf } from '../../../common/date';
import { centsToMoney, percentOneDecimal, toCents } from '../../../common/money';
import { calculateDailyAllowance } from '../../../domain/budget/daily-allowance';
import { forecastMonthKeys } from '../../../domain/forecast/forecast';
import type { AccountsService } from '../../accounts/accounts.service';
import { budgetStatus } from '../../budgets/budgets.service';
import type { DailyBudgetService } from '../../daily-budget/daily-budget.service';
import type { EventsService } from '../../events/events.service';
import type { ForecastService } from '../../reporting/forecast.service';
import type { ReportsService } from '../../reporting/reports.service';
import type { SavingsGoalsService } from '../../savings-goals/savings-goals.service';
import type { TransactionsService } from '../../transactions/transactions.service';
import { BUDGET_STATUS_LABEL } from './finance-tools';
import {
  formatDateVi,
  formatPercentValue,
  formatSignedVndMoney,
  formatTimestampVi,
  formatVndMoney,
  formatVndNumber,
  normalizeName,
  toWholeVndNumber,
  wholeVndToMoney,
} from './format';
import { defineTool, ToolError, type AnyToolDefinition, type ToolContext } from './types';

export interface InsightToolDeps {
  reports: Pick<ReportsService, 'monthly' | 'annual'>;
  forecast: Pick<ForecastService, 'simulate'>;
  events: Pick<EventsService, 'list' | 'get'>;
  dailyBudget: Pick<DailyBudgetService, 'get'>;
  transactions: Pick<TransactionsService, 'list'>;
  accounts: Pick<AccountsService, 'list' | 'activityList'>;
  savingsGoals: Pick<SavingsGoalsService, 'list' | 'listContributions'>;
}

/** Rows one account-activity answer may summarize before asking for a shorter range. */
const MAX_ACTIVITY_ROWS = 1000;
const MAX_VND = 1_000_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "2027-03" → "03/2027". */
function monthLabel(monthKey: string): string {
  return `${monthKey.slice(5, 7)}/${monthKey.slice(0, 4)}`;
}

/** Accent-free words, space-padded so `includes` only matches whole words ("mb" ∉ "techcombank"). */
function asWords(value: string): string {
  return ` ${normalizeName(value)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(' ')} `;
}

/**
 * Exact name, then whole-word containment either way, then a partial name;
 * active items beat archived ones at every step.
 */
export function findByName<T extends { name: string; isArchived?: boolean }>(
  items: readonly T[],
  name: string,
): T | null {
  const wanted = asWords(name);
  const ordered = [...items].sort((a, b) => Number(!!a.isArchived) - Number(!!b.isArchived));
  const matchers = [
    (candidate: string) => candidate === wanted,
    (candidate: string) => candidate.includes(wanted) || wanted.includes(candidate),
    (candidate: string) => wanted.trim() !== '' && candidate.includes(wanted.trim()),
  ];
  for (const matches of matchers) {
    const found = ordered.find((item) => matches(asWords(item.name)));
    if (found) return found;
  }
  return null;
}

/** Whole VND, rounded per amount the way the /budgets page rounds. */
function toWholeVnd(money: string): bigint {
  return (toCents(money) + 50n) / 100n;
}

function wholeVndMoney(vnd: bigint): string {
  return centsToMoney(vnd * 100n);
}

// ---------------------------------------------------------------------------
// get_monthly_report
// ---------------------------------------------------------------------------

function createGetMonthlyReportTool(deps: InsightToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_monthly_report',
    description:
      'Báo cáo tài chính của một tháng (mặc định tháng hiện tại): tổng thu, chi ròng (đã trừ hoàn tiền), dòng tiền ròng, tiết kiệm thực tế so với kế hoạch, tổng ngân sách tháng, chi ngoài ngân sách và 5 danh mục chi nhiều nhất. Dùng khi người dùng hỏi báo cáo, tổng kết hay thống kê theo tháng.',
    inputSchema: z.object({
      month: monthSchema.optional().describe('Tháng dạng YYYY-MM; bỏ trống để lấy tháng hiện tại.'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang lập báo cáo tháng...',
    async execute(args, ctx) {
      const monthKey = args.month ?? ctx.todayLocal.slice(0, 7);
      const year = Number(monthKey.slice(0, 4));
      const monthLabel = `${monthKey.slice(5, 7)}/${year}`;
      const report = await deps.reports.monthly(ctx.userId, {
        year,
        month: Number(monthKey.slice(5, 7)),
      });
      const { summary, budgetTotals } = report;
      const topCategories = report.categories
        .filter((row) => toCents(row.netExpenses) > 0n)
        .slice(0, 5);
      const content = JSON.stringify({
        month: monthKey,
        summary,
        budgetTotals,
        unbudgetedNetExpenses: report.unbudgetedNetExpenses,
        topCategories: topCategories.map((row) => ({
          categoryName: row.category.name,
          netExpenses: row.netExpenses,
          sharePercent: row.sharePercent,
        })),
      });

      if (summary.transactionCount === 0) {
        return {
          content,
          fallbackText: `Tháng ${monthLabel} bạn chưa có giao dịch nào nên Milo chưa có gì để báo cáo. Hãy ghi lại thu chi để Milo tổng kết giúp bạn nhé!`,
          suggestedMood: 'encouragement',
        };
      }

      const lines = [
        `Báo cáo tháng ${monthLabel}: thu ${formatVndMoney(summary.income)}, chi ${formatVndMoney(summary.netExpenses)} (${summary.transactionCount} giao dịch), dòng tiền ròng ${formatSignedVndMoney(summary.netCashFlow)}.`,
        `Tiết kiệm thực tế ${formatVndMoney(summary.actualSavings)}` +
          (toCents(summary.plannedSavings) > 0n
            ? ` / kế hoạch ${formatVndMoney(summary.plannedSavings)}.`
            : '.'),
      ];
      if (budgetTotals) {
        lines.push(
          `Ngân sách: đã dùng ${formatVndMoney(budgetTotals.actual)} / ${formatVndMoney(budgetTotals.planned)} (${formatPercentValue(budgetTotals.utilizationPercent)}) — ${BUDGET_STATUS_LABEL[budgetTotals.status] ?? budgetTotals.status}.`,
        );
      }
      if (toCents(report.unbudgetedNetExpenses) > 0n) {
        lines.push(`Chi ngoài ngân sách: ${formatVndMoney(report.unbudgetedNetExpenses)}.`);
      }
      const top = topCategories[0];
      if (top) {
        lines.push(
          `Chi nhiều nhất: ${top.category.name} (${formatVndMoney(top.netExpenses)}${top.sharePercent ? `, ${top.sharePercent}%` : ''}).`,
        );
      }

      const status = budgetTotals?.status;
      const budgetProgress: BudgetProgress | undefined =
        budgetTotals && (status === 'OK' || status === 'WARNING' || status === 'OVER')
          ? { ...budgetTotals, status }
          : undefined;
      const chartPoints = topCategories.map((row) => ({
        label: row.category.name,
        value: toWholeVndNumber(row.netExpenses),
      }));

      return {
        content,
        fallbackText: lines.join('\n'),
        suggestedMood:
          status === 'OVER'
            ? 'sad'
            : status === 'WARNING' || toCents(summary.netCashFlow) < 0n
              ? 'warning'
              : 'happy',
        uiPayload: {
          summary_card: {
            title: `Báo cáo tháng ${monthLabel}`,
            fromDate: report.period.from,
            toDate: report.period.to,
            totalExpense: summary.netExpenses,
            totalIncome: summary.income,
            net: summary.netCashFlow,
            transactionCount: summary.transactionCount,
            ...(budgetProgress ? { budgetProgress } : {}),
          },
          ...(chartPoints.length > 0
            ? {
                chart_data: {
                  type: 'pie' as const,
                  title: 'Chi tiêu theo danh mục',
                  data: chartPoints,
                },
              }
            : {}),
        },
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_financial_overview
// ---------------------------------------------------------------------------

/**
 * One-shot financial picture for a month: income, expense, net savings and
 * savings rate, total account balance, top 3 expense categories and the
 * month's budget status. Everything is computed from the same deterministic
 * services the reports page uses; the model never does the math.
 */
function createGetFinancialOverviewTool(deps: InsightToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_financial_overview',
    description:
      'Tổng quan tình hình tài chính của một tháng (mặc định tháng hiện tại) trong một lần gọi: tổng thu, tổng chi, tiết kiệm ròng, tỷ lệ tiết kiệm (%), tổng số dư tài khoản, top 3 danh mục chi nhiều nhất và tình trạng ngân sách tháng nếu có. Dùng khi người dùng hỏi "báo cáo tài chính", "tình hình tài chính", "tổng quan thu chi" — KHÔNG dùng get_transactions hay propose_transaction cho các câu này.',
    inputSchema: z.object({
      month: monthSchema.optional().describe('Tháng dạng YYYY-MM; bỏ trống để lấy tháng hiện tại.'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang tổng hợp tình hình tài chính...',
    async execute(args, ctx) {
      const monthKey = args.month ?? ctx.todayLocal.slice(0, 7);
      const year = Number(monthKey.slice(0, 4));
      const month = Number(monthKey.slice(5, 7));
      const label = monthLabel(monthKey);
      const [report, accountList] = await Promise.all([
        deps.reports.monthly(ctx.userId, { year, month }),
        deps.accounts.list(ctx.userId, { includeArchived: false }),
      ]);
      const { summary, budgetTotals } = report;
      const incomeCents = toCents(summary.income);
      const netCents = toCents(summary.netCashFlow);
      const savingsRate = incomeCents > 0n ? percentOneDecimal(netCents, incomeCents) : null;
      const topCategories = report.categories
        .filter((row) => toCents(row.netExpenses) > 0n)
        .slice(0, 3);
      const totalBalance = accountList.summary.totalBalance;

      const content = JSON.stringify({
        month: monthKey,
        totalIncome: summary.income,
        totalExpense: summary.netExpenses,
        netSavings: summary.netCashFlow,
        savingsRatePercent: savingsRate,
        totalBalance,
        transactionCount: summary.transactionCount,
        topCategories: topCategories.map((row) => ({
          categoryName: row.category.name,
          netExpenses: row.netExpenses,
          sharePercent: row.sharePercent,
        })),
        budgetStatus: budgetTotals
          ? {
              planned: budgetTotals.planned,
              actual: budgetTotals.actual,
              remaining: budgetTotals.remaining,
              utilizationPercent: budgetTotals.utilizationPercent,
              status: budgetTotals.status,
            }
          : null,
      });

      if (summary.transactionCount === 0) {
        return {
          content,
          fallbackText: `Tháng ${label} bạn chưa có giao dịch nào nên chưa có báo cáo tài chính để tổng hợp. Tổng số dư hiện tại: ${formatVndMoney(totalBalance)}. Hãy ghi lại thu chi để Milo báo cáo giúp bạn nhé!`,
          suggestedMood: 'encouragement',
        };
      }

      const lines = [
        `Tổng quan tài chính tháng ${label}: thu ${formatVndMoney(summary.income)}, chi ${formatVndMoney(summary.netExpenses)}, tiết kiệm ròng ${formatSignedVndMoney(summary.netCashFlow)}${savingsRate !== null ? ` (tỷ lệ tiết kiệm ${savingsRate}%)` : ''}.`,
        `Tổng số dư tài khoản hiện tại: ${formatVndMoney(totalBalance)}.`,
      ];
      if (topCategories.length > 0) {
        lines.push(
          `Chi nhiều nhất: ${topCategories
            .map(
              (row) =>
                `${row.category.name} ${formatVndMoney(row.netExpenses)}${row.sharePercent ? ` (${row.sharePercent}%)` : ''}`,
            )
            .join(', ')}.`,
        );
      }
      if (budgetTotals) {
        lines.push(
          `Ngân sách tháng: đã dùng ${formatVndMoney(budgetTotals.actual)} / ${formatVndMoney(budgetTotals.planned)} (${formatPercentValue(budgetTotals.utilizationPercent)}) — ${BUDGET_STATUS_LABEL[budgetTotals.status] ?? budgetTotals.status}.`,
        );
      }

      const status = budgetTotals?.status;
      const budgetProgress: BudgetProgress | undefined =
        budgetTotals && (status === 'OK' || status === 'WARNING' || status === 'OVER')
          ? { ...budgetTotals, status }
          : undefined;
      const chartPoints = topCategories.map((row) => ({
        label: row.category.name,
        value: toWholeVndNumber(row.netExpenses),
      }));

      return {
        content,
        fallbackText: lines.join('\n'),
        suggestedMood:
          status === 'OVER'
            ? 'sad'
            : status === 'WARNING' || netCents < 0n
              ? 'warning'
              : 'happy',
        uiPayload: {
          summary_card: {
            title: `Tổng quan tài chính tháng ${label}`,
            fromDate: report.period.from,
            toDate: report.period.to,
            totalExpense: summary.netExpenses,
            totalIncome: summary.income,
            net: summary.netCashFlow,
            transactionCount: summary.transactionCount,
            ...(budgetProgress ? { budgetProgress } : {}),
          },
          ...(chartPoints.length > 0
            ? {
                chart_data: {
                  type: 'pie' as const,
                  title: 'Chi tiêu theo danh mục',
                  data: chartPoints,
                },
              }
            : {}),
        },
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_daily_budget_status
// ---------------------------------------------------------------------------

function createGetDailyBudgetStatusTool(deps: InsightToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_daily_budget_status',
    description:
      'Xem hạn mức chi tiêu mỗi ngày người dùng tự đặt ở trang Ngân sách (tab Hạn mức ngày): hôm nay được tiêu bao nhiêu, đã tiêu bao nhiêu, còn lại hoặc vượt bao nhiêu, ngày mai được bao nhiêu và cả kỳ còn bao nhiêu. Khác với ngân sách tháng theo danh mục (get_budget_status).',
    inputSchema: z.object({}),
    level: 'L0',
    statusMessage: 'Milo đang kiểm tra hạn mức chi tiêu mỗi ngày...',
    async execute(_args, ctx) {
      const config = await deps.dailyBudget.get(ctx.userId);
      if (!config?.enabled) {
        return {
          content: JSON.stringify({ enabled: false }),
          fallbackText:
            'Bạn chưa bật hạn mức chi tiêu mỗi ngày. Hãy bật trong trang Ngân sách (tab Hạn mức ngày) để Milo cho bạn biết mỗi ngày được tiêu bao nhiêu nhé!',
          suggestedMood: 'encouragement',
        };
      }

      // Same data the /budgets page reads: every EXPENSE in the period, included categories only.
      const periodEnd = addDaysToDateOnly(config.startDate, config.days - 1);
      const included = new Set(config.includedCategoryIds);
      const spentByDate = new Map<string, bigint>();
      for (let page = 1; ; page += 1) {
        const result = await deps.transactions.list(ctx.userId, {
          type: 'EXPENSE',
          from: config.startDate,
          to: periodEnd,
          page,
          pageSize: MAX_PAGE_SIZE,
          sort: 'date_asc',
        });
        for (const transaction of result.data) {
          if (!included.has(transaction.category.id)) continue;
          const date = transaction.transactionDate;
          spentByDate.set(date, (spentByDate.get(date) ?? 0n) + toWholeVnd(transaction.amount));
        }
        if (result.data.length < MAX_PAGE_SIZE || page >= result.meta.totalPages) break;
      }

      const totalAmount = toWholeVnd(config.totalAmount);
      const plan = calculateDailyAllowance({
        totalAmount,
        startDate: config.startDate,
        days: config.days,
        today: ctx.todayLocal,
        spentByDate,
      });
      const { today, tomorrow } = plan;
      const content = JSON.stringify({
        enabled: true,
        status: plan.status,
        periodStart: plan.periodStart,
        periodEnd: plan.periodEnd,
        totalAmount: wholeVndMoney(totalAmount),
        totalSpent: wholeVndMoney(plan.totalSpent),
        remainingBudget: wholeVndMoney(plan.remainingBudget),
        today: today
          ? {
              date: today.date,
              allowance: wholeVndMoney(today.allowance),
              spent: wholeVndMoney(today.spent),
              remaining: wholeVndMoney(today.allowance - today.spent),
            }
          : null,
        tomorrow: tomorrow
          ? {
              date: tomorrow.date,
              allowance: wholeVndMoney(tomorrow.allowance),
              initialAllowance: wholeVndMoney(tomorrow.initialAllowance),
              reduced: tomorrow.reduced,
            }
          : null,
      });

      if (!today) {
        // Today is outside the period: NOT_STARTED or ENDED.
        return plan.status === 'NOT_STARTED'
          ? {
              content,
              fallbackText: `Hạn mức chi tiêu mỗi ngày của bạn bắt đầu từ ${formatDateVi(plan.periodStart)}: ${formatVndNumber(totalAmount)} cho ${config.days} ngày (khoảng ${formatVndNumber(plan.baseDailyAllowance)}/ngày).`,
              suggestedMood: 'encouragement',
            }
          : {
              content,
              fallbackText: `Kỳ hạn mức chi tiêu mỗi ngày đã kết thúc ngày ${formatDateVi(plan.periodEnd)}: bạn đã tiêu ${formatVndNumber(plan.totalSpent)} / ${formatVndNumber(totalAmount)}. Bạn có thể đặt kỳ mới trong trang Ngân sách nhé!`,
              suggestedMood: 'reminder',
            };
      }

      const remainingToday = today.allowance - today.spent;
      const lines = [
        `Hôm nay (${formatDateVi(today.date)}) bạn được tiêu ${formatVndNumber(today.allowance)}, đã tiêu ${formatVndNumber(today.spent)}, ${remainingToday >= 0n ? `còn ${formatVndNumber(remainingToday)}` : `vượt ${formatVndNumber(-remainingToday)}`}.`,
      ];
      if (tomorrow) {
        lines.push(
          `Ngày mai được tiêu ${formatVndNumber(tomorrow.allowance)}${tomorrow.reduced ? ` (giảm từ ${formatVndNumber(tomorrow.initialAllowance)} vì đã chi vượt)` : ''}.`,
        );
      }
      lines.push(
        plan.remainingBudget > 0n
          ? `Cả kỳ còn ${formatVndNumber(plan.remainingBudget)} / ${formatVndNumber(totalAmount)} đến hết ${formatDateVi(plan.periodEnd)}.`
          : `Bạn đã dùng hết hạn mức ${formatVndNumber(totalAmount)} của cả kỳ (đến ${formatDateVi(plan.periodEnd)}).`,
      );

      return {
        content,
        fallbackText: lines.join('\n'),
        suggestedMood:
          plan.status === 'TODAY_OVER'
            ? 'warning'
            : plan.status === 'BUDGET_EXHAUSTED'
              ? 'sad'
              : 'happy',
        uiPayload: {
          summary_card: {
            title: `Hạn mức hôm nay ${formatDateVi(today.date)}`,
            fromDate: today.date,
            toDate: today.date,
            budgetProgress: {
              planned: wholeVndMoney(today.allowance),
              actual: wholeVndMoney(today.spent),
              remaining: wholeVndMoney(remainingToday),
              utilizationPercent: percentOneDecimal(today.spent, today.allowance),
              status: remainingToday < 0n ? 'OVER' : 'OK',
            },
          },
        },
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_account_activity
// ---------------------------------------------------------------------------

function createGetAccountActivityTool(deps: InsightToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_account_activity',
    description:
      'Xem biến động của MỘT tài khoản theo tên (ví dụ "Tiền mặt", "Techcombank"): tổng tiền vào/ra trong khoảng ngày (mặc định 30 ngày gần nhất), số dư hiện tại và các giao dịch/chuyển khoản gần nhất của tài khoản đó. Dùng khi người dùng hỏi một tài khoản cụ thể có biến động gì, tiền vào/ra bao nhiêu.',
    inputSchema: z.object({
      accountName: z.string().trim().min(1).max(60).describe('Tên tài khoản cần xem.'),
      fromDate: dateOnlySchema
        .optional()
        .describe('Từ ngày YYYY-MM-DD (tính cả ngày này); bỏ trống = 30 ngày gần nhất.'),
      toDate: dateOnlySchema
        .optional()
        .describe('Đến ngày YYYY-MM-DD (tính cả ngày này); bỏ trống = hôm nay.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(20)
        .optional()
        .describe('Số giao dịch gần nhất trả về (mặc định 5, tối đa 20).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang xem biến động tài khoản...',
    async execute(args, ctx) {
      const toDate = args.toDate ?? ctx.todayLocal;
      const fromDate = args.fromDate ?? addDaysToDateOnly(toDate, -29);
      if (fromDate > toDate) throw new ToolError('fromDate phải trước hoặc bằng toDate.');

      const { data: accounts } = await deps.accounts.list(ctx.userId, { includeArchived: true });
      const account = findByName(accounts, args.accountName);
      if (!account) {
        const available = accounts.map((item) => item.name).join(', ');
        throw new ToolError(
          `Không tìm thấy tài khoản "${args.accountName}". Tài khoản hiện có: ${available || 'chưa có'}.`,
        );
      }

      // activityList loads the account history and slices it in memory, so one
      // large page is cheaper than paging (oldest first).
      const result = await deps.accounts.activityList(ctx.userId, account.id, {
        from: fromDate,
        to: toDate,
        page: 1,
        pageSize: MAX_ACTIVITY_ROWS,
      });
      if (result.meta.total > result.data.length) {
        throw new ToolError(
          `Tài khoản ${account.name} có ${result.meta.total} giao dịch trong khoảng này, quá nhiều để tóm tắt. Hãy chọn khoảng ngày ngắn hơn.`,
        );
      }

      let inCents = 0n;
      let outCents = 0n;
      for (const item of result.data) {
        if (item.direction === 'IN') inCents += toCents(item.amount);
        else outCents += toCents(item.amount);
      }
      const recent = result.data
        .slice(-(args.limit ?? 5))
        .reverse()
        .map((item) => ({
          date: item.businessDate,
          kind: item.kind,
          subtype: item.subtype,
          direction: item.direction,
          amount: item.amount,
          description: item.description,
          ...(item.category ? { categoryName: item.category.name } : {}),
          ...(item.counterpartyName ? { counterpartyName: item.counterpartyName } : {}),
        }));
      const totalIn = centsToMoney(inCents);
      const totalOut = centsToMoney(outCents);
      const content = JSON.stringify({
        accountName: account.name,
        accountType: account.type,
        isArchived: account.isArchived,
        currentBalance: account.balance,
        fromDate,
        toDate,
        totalIn,
        totalOut,
        activityCount: result.data.length,
        recent,
      });

      const range = `từ ${formatDateVi(fromDate)} đến ${formatDateVi(toDate)}`;
      const balanceText = `Số dư hiện tại: ${formatVndMoney(account.balance)}.`;
      if (recent.length === 0) {
        return {
          content,
          fallbackText: `Tài khoản ${account.name} không có biến động nào ${range}. ${balanceText}`,
          suggestedMood: 'encouragement',
        };
      }
      const lines = recent.map(
        (item) =>
          `• ${formatDateVi(item.date)} — ${item.description}: ${item.direction === 'IN' ? '+' : '-'}${formatVndMoney(item.amount)}`,
      );
      return {
        content,
        fallbackText:
          `Tài khoản ${account.name} ${range}: tiền vào ${formatVndMoney(totalIn)}, tiền ra ${formatVndMoney(totalOut)} (${result.data.length} giao dịch). ${balanceText}\n` +
          lines.join('\n'),
        suggestedMood: toCents(account.balance) < 0n ? 'warning' : 'happy',
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_goal_contributions
// ---------------------------------------------------------------------------

function createGetGoalContributionsTool(deps: InsightToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_goal_contributions',
    description:
      'Xem lịch sử nạp/rút của MỘT mục tiêu tiết kiệm theo tên (mới nhất trước) cùng số dư, số tiền mục tiêu và % tiến độ. Dùng khi người dùng hỏi đã nạp/rút quỹ nào bao nhiêu, khi nào. Chỉ đọc, không nạp hay rút giúp người dùng.',
    inputSchema: z.object({
      goalName: z.string().trim().min(1).max(100).describe('Tên mục tiêu tiết kiệm cần xem.'),
      direction: z
        .enum(['CONTRIBUTE', 'WITHDRAW'])
        .optional()
        .describe('CONTRIBUTE = nạp vào, WITHDRAW = rút ra; bỏ trống để lấy cả hai.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(20)
        .optional()
        .describe('Số lần nạp/rút gần nhất trả về (mặc định 5, tối đa 20).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang xem lịch sử nạp/rút quỹ...',
    async execute(args, ctx) {
      const { data: goals } = await deps.savingsGoals.list(ctx.userId, {});
      const goal = findByName(goals, args.goalName);
      if (!goal) {
        const available = goals.map((item) => item.name).join(', ');
        throw new ToolError(
          `Không tìm thấy mục tiêu tiết kiệm "${args.goalName}". Mục tiêu hiện có: ${available || 'chưa có'}.`,
        );
      }

      const result = await deps.savingsGoals.listContributions(ctx.userId, goal.id, {
        page: 1,
        pageSize: args.limit ?? 5,
        ...(args.direction ? { direction: args.direction } : {}),
      });
      const contributions = result.data.map((row) => ({
        date: row.contributionDate,
        direction: row.direction,
        amount: row.amount,
        fromAccount: row.fromAccount.name,
        toAccount: row.toAccount.name,
        runningBalance: row.runningBalance,
        ...(row.note ? { note: row.note } : {}),
      }));
      const content = JSON.stringify({
        goalName: goal.name,
        status: goal.status,
        targetAmount: goal.targetAmount,
        currentBalance: goal.currentBalance,
        progressPercent: goal.progressPercent,
        totalMatching: result.meta.total,
        contributions,
      });

      const kind =
        args.direction === 'CONTRIBUTE' ? 'nạp' : args.direction === 'WITHDRAW' ? 'rút' : 'nạp/rút';
      const progress = `${formatVndMoney(goal.currentBalance)} / ${formatVndMoney(goal.targetAmount)} (${formatPercentValue(goal.progressPercent)})`;
      if (contributions.length === 0) {
        return {
          content,
          fallbackText: `Mục tiêu ${goal.name} chưa có lần ${kind} nào. Hiện có ${progress}.`,
          suggestedMood: 'encouragement',
        };
      }
      const lines = contributions.map((row) =>
        row.direction === 'CONTRIBUTE'
          ? `• ${formatDateVi(row.date)} — Nạp +${formatVndMoney(row.amount)} từ ${row.fromAccount}`
          : `• ${formatDateVi(row.date)} — Rút -${formatVndMoney(row.amount)} về ${row.toAccount}`,
      );
      return {
        content,
        fallbackText:
          `Mục tiêu ${goal.name} hiện có ${progress}; ${result.meta.total} lần ${kind}, gần nhất:\n` +
          lines.join('\n'),
        suggestedMood: goal.progressPercent === '100.0' ? 'celebration' : 'saving',
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_annual_report
// ---------------------------------------------------------------------------

function createGetAnnualReportTool(deps: InsightToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_annual_report',
    description:
      'Báo cáo tài chính cả năm (mặc định năm hiện tại): tổng thu, chi ròng, dòng tiền ròng, tiết kiệm thực tế so với mục tiêu tiết kiệm năm, tháng tốt nhất/kém nhất, số liệu từng tháng (thu, chi, ngân sách), danh mục chi nhiều nhất và tiến độ mục tiêu năm. Dùng khi người dùng hỏi về cả năm hoặc tháng nào trong năm chi nhiều/ít nhất.',
    inputSchema: z.object({
      year: z
        .number()
        .int()
        .min(2000)
        .max(2100)
        .optional()
        .describe('Năm cần xem; bỏ trống = năm hiện tại.'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang tổng hợp báo cáo năm...',
    async execute(args, ctx) {
      const currentYear = Number(ctx.todayLocal.slice(0, 4));
      const year = args.year ?? currentYear;
      const report = await deps.reports.annual(ctx.userId, { year }, ctx.now);
      const { summary } = report;
      // Months after the current one have no data yet.
      const lastMonth =
        year < currentYear ? 12 : year === currentYear ? Number(ctx.todayLocal.slice(5, 7)) : 0;
      const months = report.monthly.filter((row) => row.month <= lastMonth);
      const topCategories = report.categories
        .filter((row) => toCents(row.netExpenses) > 0n)
        .slice(0, 5);
      const goals = report.annualGoals.filter((goal) => goal.status !== 'CANCELLED');
      const content = JSON.stringify({
        year,
        summary,
        bestMonth: report.bestMonth,
        worstMonth: report.worstMonth,
        unbudgetedNetExpenses: report.unbudgetedNetExpenses,
        monthly: months.map((row) => ({
          month: row.month,
          income: row.income,
          netExpenses: row.netExpenses,
          netCashFlow: row.netCashFlow,
          budgetPlanned: row.budgetPlanned,
          budgetActual: row.budgetActual,
        })),
        topCategories: topCategories.map((row) => ({
          categoryName: row.category.name,
          netExpenses: row.netExpenses,
          sharePercent: row.sharePercent,
        })),
        annualGoals: goals.map((goal) => ({
          title: goal.title,
          status: goal.status,
          progressPercent: goal.progressPercent,
        })),
        savingsGoals: report.savingsGoals.map((goal) => ({
          name: goal.name,
          status: goal.status,
          currentBalance: goal.currentBalance,
          targetAmount: goal.targetAmount,
          progressPercent: goal.progressPercent,
        })),
      });

      if (summary.transactionCount === 0) {
        return {
          content,
          fallbackText: `Năm ${year} bạn chưa có giao dịch nào nên Milo chưa có gì để tổng kết. Hãy ghi lại thu chi để Milo báo cáo giúp bạn nhé!`,
          suggestedMood: 'encouragement',
        };
      }

      const lines = [
        `Năm ${year}: thu ${formatVndMoney(summary.income)}, chi ${formatVndMoney(summary.netExpenses)} (${summary.transactionCount} giao dịch), dòng tiền ròng ${formatSignedVndMoney(summary.netCashFlow)}.`,
        `Tiết kiệm thực tế ${formatVndMoney(summary.actualSavings)}` +
          (toCents(summary.annualSavingsTarget) > 0n
            ? ` / mục tiêu năm ${formatVndMoney(summary.annualSavingsTarget)} (${formatPercentValue(summary.annualSavingsProgressPercent)}).`
            : '.'),
      ];
      const { bestMonth, worstMonth } = report;
      if (bestMonth && worstMonth && bestMonth.month !== worstMonth.month) {
        lines.push(
          `Tháng tốt nhất: ${bestMonth.month}/${year} (${formatSignedVndMoney(bestMonth.netCashFlow)}); kém nhất: ${worstMonth.month}/${year} (${formatSignedVndMoney(worstMonth.netCashFlow)}).`,
        );
      }
      const top = topCategories[0];
      if (top) {
        lines.push(
          `Chi nhiều nhất: ${top.category.name} (${formatVndMoney(top.netExpenses)}${top.sharePercent ? `, ${top.sharePercent}%` : ''}).`,
        );
      }
      if (toCents(report.unbudgetedNetExpenses) > 0n) {
        lines.push(`Chi ngoài ngân sách: ${formatVndMoney(report.unbudgetedNetExpenses)}.`);
      }
      if (goals.length > 0) {
        const achieved = goals.filter((goal) => goal.status === 'ACHIEVED').length;
        lines.push(`Mục tiêu năm: đã đạt ${achieved}/${goals.length}.`);
      }

      const progress = summary.annualSavingsProgressPercent;
      return {
        content,
        fallbackText: lines.join('\n'),
        suggestedMood:
          toCents(summary.netCashFlow) < 0n
            ? 'warning'
            : progress !== null && Number(progress) >= 100
              ? 'celebration'
              : 'happy',
        uiPayload: {
          summary_card: {
            title: `Báo cáo năm ${year}`,
            fromDate: report.period.from,
            toDate: report.period.to,
            totalExpense: summary.netExpenses,
            totalIncome: summary.income,
            net: summary.netCashFlow,
            transactionCount: summary.transactionCount,
          },
          ...(months.length > 0
            ? {
                chart_data: {
                  type: 'bar' as const,
                  title: 'Chi tiêu theo tháng',
                  data: months.map((row) => ({
                    label: `T${row.month}`,
                    value: toWholeVndNumber(row.netExpenses),
                  })),
                },
              }
            : {}),
        },
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_event_detail
// ---------------------------------------------------------------------------

// shortcut: name search covers events from 1 year ago to 2 years ahead; widen if users ask about older ones.
const EVENT_SEARCH_PAST_DAYS = 365;
const EVENT_SEARCH_FUTURE_DAYS = 730;

/** Local start/end dates; all-day `endAt` is exclusive (next local midnight). */
function eventLocalDates(
  event: { startAt: string; endAt: string },
  timezone: string,
): { from: string; to: string } {
  return {
    from: localDateOf(new Date(event.startAt), timezone),
    to: localDateOf(new Date(Date.parse(event.endAt) - 1), timezone),
  };
}

/** Resolves an event by the name the user typed (event ids are never shown to the model). */
export async function findEventByName(
  events: Pick<EventsService, 'list'>,
  ctx: ToolContext,
  eventName: string,
): Promise<{ id: string; name: string }> {
  const nowMs = ctx.now.getTime();
  const { data } = await events.list(ctx.userId, {
    from: new Date(nowMs - EVENT_SEARCH_PAST_DAYS * DAY_MS).toISOString(),
    to: new Date(nowMs + EVENT_SEARCH_FUTURE_DAYS * DAY_MS).toISOString(),
  });
  // Upcoming/ongoing events win name ties (soonest first), then past ones (most recent first).
  const ordered = [
    ...data.filter((event) => Date.parse(event.endAt) > nowMs),
    ...data.filter((event) => Date.parse(event.endAt) <= nowMs).reverse(),
  ];
  const match = findByName(
    ordered.map((event) => ({ id: event.id, name: event.title })),
    eventName,
  );
  if (!match) {
    const available = ordered
      .slice(0, 10)
      .map((event) => event.title)
      .join(', ');
    throw new ToolError(
      `Không tìm thấy sự kiện "${eventName}". Sự kiện gần đây: ${available || 'chưa có'}.`,
    );
  }
  return match;
}

function createGetEventDetailTool(deps: InsightToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_event_detail',
    description:
      'Xem chi tiết MỘT sự kiện theo tên (ví dụ "Đà Lạt", "sinh nhật mẹ"): thời gian, chi phí dự trù so với đã chi (còn cần chi hay đã vượt), từng dòng chi phí, checklist, lịch trình tiếp theo và các món mua sắm liên quan. Dùng khi người dùng hỏi một sự kiện/chuyến đi cụ thể còn thiếu bao nhiêu hay đã chuẩn bị đến đâu.',
    inputSchema: z.object({
      eventName: z.string().trim().min(1).max(120).describe('Tên hoặc một phần tên sự kiện.'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang xem chi tiết sự kiện...',
    async execute(args, ctx) {
      const nowMs = ctx.now.getTime();
      const match = await findEventByName(deps.events, ctx, args.eventName);

      const event = await deps.events.get(ctx.userId, match.id);
      const dates = eventLocalDates(event, ctx.timezone);
      const when = event.allDay
        ? dates.from === dates.to
          ? formatDateVi(dates.from)
          : `${formatDateVi(dates.from)} – ${formatDateVi(dates.to)}`
        : formatTimestampVi(event.startAt, ctx.timezone);
      const estimated = toCents(event.totals.estimatedCost);
      const actual = toCents(event.totals.actualCost);
      const remaining = estimated - actual;
      const openChecklist = event.checklistItems.filter((item) => !item.isDone);
      const doneCount = event.checklistItems.length - openChecklist.length;
      const nextSchedule = event.scheduleItems
        .filter((item) => Date.parse(item.startAt) >= nowMs)
        .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0];
      const pendingShopping = event.shoppingItems.filter((item) => item.status === 'PLANNED');
      const content = JSON.stringify({
        title: event.title,
        category: event.category,
        status: event.status,
        when,
        location: event.location,
        note: 'estimatedCost/plannedAmount là chi phí DỰ TRÙ (kế hoạch); actual là số đã chi thật từ giao dịch liên kết.',
        totals: event.totals,
        remainingToSpend: centsToMoney(remaining > 0n ? remaining : 0n),
        overBudget: centsToMoney(remaining < 0n ? -remaining : 0n),
        costLines: event.costLines.map((line) => ({
          title: line.title,
          categoryName: line.category?.name ?? null,
          plannedAmount: line.plannedAmount,
          actualAmount: line.actualAmount,
          hasTransaction: line.transaction !== null,
        })),
        checklist: {
          done: doneCount,
          total: event.checklistItems.length,
          open: openChecklist.slice(0, 5).map((item) => item.title),
        },
        nextSchedule: nextSchedule
          ? {
              title: nextSchedule.title,
              at: formatTimestampVi(nextSchedule.startAt, ctx.timezone),
            }
          : null,
        shopping: event.shoppingItems.slice(0, 10).map((item) => ({
          name: item.name,
          status: item.status,
          estimatedPrice: item.estimatedPrice,
          actualPrice: item.actualPrice,
        })),
      });

      const lines = [
        `${event.title} — ${when}${event.location ? ` tại ${event.location}` : ''}${event.status === 'CANCELLED' ? ' (đã huỷ)' : ''}.`,
      ];
      if (estimated > 0n || actual > 0n) {
        lines.push(
          `Chi phí dự trù ${formatVndMoney(event.totals.estimatedCost)}, đã chi ${formatVndMoney(event.totals.actualCost)} → ${
            remaining >= 0n
              ? `còn cần chi ${formatVndMoney(centsToMoney(remaining))}`
              : `vượt dự trù ${formatVndMoney(centsToMoney(-remaining))}`
          }.`,
        );
      } else {
        lines.push('Sự kiện chưa có dòng chi phí dự trù nào.');
      }
      if (event.checklistItems.length > 0) {
        const open = openChecklist
          .slice(0, 3)
          .map((item) => item.title)
          .join(', ');
        lines.push(
          `Checklist ${doneCount}/${event.checklistItems.length}${open ? `, còn: ${open}` : ''}.`,
        );
      }
      if (nextSchedule) {
        lines.push(
          `Lịch trình tiếp theo: ${nextSchedule.title} lúc ${formatTimestampVi(nextSchedule.startAt, ctx.timezone)}.`,
        );
      }
      if (event.shoppingItems.length > 0) {
        lines.push(
          `Mua sắm: còn ${pendingShopping.length}/${event.shoppingItems.length} món chưa mua.`,
        );
      }

      return {
        content,
        fallbackText: lines.join('\n'),
        suggestedMood:
          remaining < 0n ? 'warning' : Date.parse(event.endAt) > nowMs ? 'reminder' : 'happy',
        ...(estimated > 0n
          ? {
              uiPayload: {
                summary_card: {
                  title: `Chi phí ${event.title}`,
                  fromDate: dates.from,
                  toDate: dates.to,
                  totalExpense: event.totals.actualCost,
                  budgetProgress: {
                    planned: event.totals.estimatedCost,
                    actual: event.totals.actualCost,
                    remaining: centsToMoney(remaining),
                    utilizationPercent: event.totals.utilizationPercent,
                    status: budgetStatus(estimated, actual),
                  },
                },
              },
            }
          : {}),
      };
    },
  });
}

// ---------------------------------------------------------------------------
// simulate_forecast
// ---------------------------------------------------------------------------

function createSimulateForecastTool(deps: InsightToolDeps): AnyToolDefinition {
  const wholeVnd = (min: number) => z.number().int().min(min).max(MAX_VND);
  return defineTool({
    name: 'simulate_forecast',
    description:
      'Dự báo ƯỚC TÍNH số dư khả dụng và dòng tiền các tháng tới (bắt đầu từ tháng sau, mặc định 12 tháng) từ thu chi trung bình 3 tháng gần nhất cùng mua sắm và sự kiện đã lên kế hoạch, kèm đánh giá mục tiêu tiết kiệm năm. Dùng cho câu hỏi dự báo/what-if như "nếu mua xe 20 triệu vào tháng 3 thì số dư thấp nhất còn bao nhiêu", "nếu tăng thu nhập 2 triệu từ tháng 4 thì cuối năm còn bao nhiêu". Chỉ mô phỏng, không ghi gì vào sổ.',
    inputSchema: z.object({
      horizonMonths: z
        .number()
        .int()
        .min(1)
        .max(24)
        .optional()
        .describe('Số tháng dự báo kể từ tháng sau (mặc định 12, tối đa 24).'),
      monthlyIncome: wholeVnd(0)
        .optional()
        .describe(
          'Thu nhập mỗi tháng (VND nguyên) chỉ khi người dùng nêu rõ cả thu lẫn chi hằng tháng; bỏ trống = trung bình 3 tháng gần nhất.',
        ),
      monthlyExpenses: wholeVnd(0)
        .optional()
        .describe('Chi tiêu mỗi tháng (VND nguyên), luôn đi cùng monthlyIncome.'),
      openingBalance: z
        .number()
        .int()
        .min(-MAX_VND)
        .max(MAX_VND)
        .optional()
        .describe('Số dư khả dụng ban đầu (VND nguyên); bỏ trống = số dư hiện tại.'),
      safetyBuffer: wholeVnd(0)
        .optional()
        .describe('Mức số dư an toàn tối thiểu muốn giữ (VND nguyên).'),
      includePlannedShopping: z
        .boolean()
        .optional()
        .describe('Tính các món mua sắm đã lên kế hoạch (mặc định có).'),
      includePlannedEvents: z
        .boolean()
        .optional()
        .describe('Tính chi phí dự trù của sự kiện (mặc định có).'),
      adjustments: z
        .array(
          z.object({
            label: z.string().trim().min(1).max(80).describe('Tên ngắn, ví dụ "Mua xe".'),
            direction: z
              .enum(['INCOME', 'EXPENSE'])
              .describe('INCOME = thêm thu, EXPENSE = thêm chi.'),
            amount: wholeVnd(1).describe('Số tiền (VND nguyên) cho mỗi tháng áp dụng.'),
            startMonth: monthSchema.describe('Tháng bắt đầu YYYY-MM, nằm trong kỳ dự báo.'),
            endMonth: monthSchema
              .optional()
              .describe('Tháng kết thúc YYYY-MM nếu khoản này lặp lại hằng tháng đến tháng đó.'),
            repeatMonthly: z
              .boolean()
              .optional()
              .describe(
                'true = lặp lại mỗi tháng đến hết kỳ dự báo; bỏ trống và không có endMonth = khoản một lần.',
              ),
          }),
        )
        .max(20)
        .optional()
        .describe('Các thay đổi giả định (what-if) cộng thêm vào dự báo.'),
    }),
    level: 'L1',
    statusMessage: 'Milo đang mô phỏng dòng tiền...',
    async execute(args, ctx) {
      const horizonMonths = args.horizonMonths ?? 12;
      // Same horizon the service derives from the user's "today": next month onwards.
      const monthKeys = forecastMonthKeys(ctx.todayLocal.slice(0, 7), horizonMonths);
      const first = monthKeys[0]!;
      const last = monthKeys[monthKeys.length - 1]!;
      const custom = args.monthlyIncome !== undefined || args.monthlyExpenses !== undefined;
      if (custom && (args.monthlyIncome === undefined || args.monthlyExpenses === undefined)) {
        throw new ToolError(
          'Cần cả monthlyIncome và monthlyExpenses khi tự đặt thu chi hằng tháng; nếu chỉ thay đổi một khoản, hãy dùng adjustments.',
        );
      }
      const outsideHorizon = (key: string) => key < first || key > last;
      const adjustments = (args.adjustments ?? []).map((item, index) => {
        const endMonth = item.endMonth ?? (item.repeatMonthly ? last : null);
        if (
          outsideHorizon(item.startMonth) ||
          (endMonth !== null && (outsideHorizon(endMonth) || endMonth < item.startMonth))
        ) {
          throw new ToolError(
            `adjustments[${index}]: startMonth/endMonth phải nằm trong kỳ dự báo ${first} đến ${last}, endMonth không trước startMonth.`,
          );
        }
        return {
          label: item.label,
          direction: item.direction,
          amount: wholeVndToMoney(item.amount),
          startMonth: item.startMonth,
          endMonth,
        };
      });
      const parsed = forecastSimulateSchema.safeParse({
        horizonMonths,
        baselineMode: custom ? 'CUSTOM' : 'TRAILING_3_MONTHS',
        ...(custom
          ? {
              customMonthlyIncome: wholeVndToMoney(args.monthlyIncome ?? 0),
              customMonthlyExpenses: wholeVndToMoney(args.monthlyExpenses ?? 0),
            }
          : {}),
        ...(args.openingBalance !== undefined
          ? { openingLiquidBalance: wholeVndToMoney(args.openingBalance) }
          : {}),
        ...(args.safetyBuffer !== undefined
          ? { safetyBuffer: wholeVndToMoney(args.safetyBuffer) }
          : {}),
        ...(args.includePlannedShopping !== undefined
          ? { includePlannedShopping: args.includePlannedShopping }
          : {}),
        ...(args.includePlannedEvents !== undefined
          ? { includePlannedEvents: args.includePlannedEvents }
          : {}),
        adjustments,
      });
      if (!parsed.success) {
        throw new ToolError(
          `Tham số dự báo không hợp lệ: ${parsed.error.issues[0]?.message ?? 'kiểm tra lại các giá trị'}.`,
        );
      }

      const forecast = await deps.forecast.simulate(ctx.userId, parsed.data, ctx.now);
      const { assumptions, totals, months } = forecast;
      const lastMonth = months[months.length - 1]?.month ?? last;
      const minimum = toCents(totals.minimumLiquidBalance);
      const lowest = months.find((row) => toCents(row.closingLiquidBalance) === minimum);
      const warningMonth = (code: string) =>
        forecast.warnings.find((warning) => warning.code === code)?.month;
      const negativeMonth = warningMonth('NEGATIVE_BALANCE');
      const breachMonth = warningMonth('BUFFER_BREACH');
      const content = JSON.stringify({
        note: 'Số liệu ƯỚC TÍNH từ dữ liệu hiện có, không phải giao dịch thật; công cụ không ghi gì vào sổ.',
        horizon: forecast.horizon,
        assumptions,
        adjustments,
        totals,
        months: months.map((row) => ({
          month: row.month,
          totalIncome: row.totalIncome,
          totalExpenses: row.totalExpenses,
          netCashFlow: row.netCashFlow,
          closingLiquidBalance: row.closingLiquidBalance,
        })),
        annualAssessment: forecast.annualAssessment,
        warnings: forecast.warnings.map(({ code, month }) => ({ code, month })),
      });

      const lines = [
        `Dự báo ước tính ${horizonMonths} tháng (${monthLabel(forecast.horizon.startMonth)} → ${monthLabel(lastMonth)}), dựa trên ${
          assumptions.baselineMode === 'CUSTOM' ? 'thu chi bạn đặt' : 'trung bình 3 tháng gần nhất'
        }: thu ${formatVndMoney(assumptions.monthlyIncome)}, chi ${formatVndMoney(assumptions.monthlyExpenses)} mỗi tháng.`,
        `Số dư khả dụng: hiện ${formatVndMoney(assumptions.openingLiquidBalance)} → cuối kỳ ${formatVndMoney(totals.endingLiquidBalance)}; thấp nhất ${formatVndMoney(totals.minimumLiquidBalance)}${lowest ? ` (tháng ${monthLabel(lowest.month)})` : ''}.`,
      ];
      if (negativeMonth) {
        lines.push(`Cảnh báo: số dư có thể âm từ tháng ${monthLabel(negativeMonth)}.`);
      } else if (breachMonth) {
        lines.push(
          `Cảnh báo: số dư có thể xuống dưới mức an toàn ${formatVndMoney(assumptions.safetyBuffer)} từ tháng ${monthLabel(breachMonth)}.`,
        );
      }
      if (totals.negativeCashFlowMonths.length > 0) {
        lines.push(
          `Tháng chi nhiều hơn thu: ${totals.negativeCashFlowMonths.slice(0, 6).map(monthLabel).join(', ')}.`,
        );
      }
      for (const row of forecast.annualAssessment) {
        if (toCents(row.annualSavingsTarget) <= 0n) continue;
        lines.push(
          `Mục tiêu tiết kiệm năm ${row.year}: dự kiến ${formatVndMoney(row.projectedAnnualSavings)} / ${formatVndMoney(row.annualSavingsTarget)}${row.attainmentPercent ? ` (${row.attainmentPercent}%)` : ''}.`,
        );
      }
      lines.push('Đây chỉ là ước tính, không phải số liệu thật; Milo không ghi gì vào sổ.');

      return {
        content,
        fallbackText: lines.join('\n'),
        suggestedMood: negativeMonth || breachMonth ? 'warning' : 'thinking',
        uiPayload: {
          chart_data: {
            type: 'bar',
            title: 'Số dư cuối tháng (ước tính)',
            data: months.map((row) => ({
              label: monthLabel(row.month),
              value: toWholeVndNumber(row.closingLiquidBalance),
            })),
          },
        },
      };
    },
  });
}

export function createInsightTools(deps: InsightToolDeps): AnyToolDefinition[] {
  return [
    createGetFinancialOverviewTool(deps),
    createGetMonthlyReportTool(deps),
    createGetDailyBudgetStatusTool(deps),
    createGetAccountActivityTool(deps),
    createGetGoalContributionsTool(deps),
    createGetAnnualReportTool(deps),
    createGetEventDetailTool(deps),
    createSimulateForecastTool(deps),
  ];
}
