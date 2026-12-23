import { z } from 'zod';
import { dateOnlySchema, monthSchema, type CategoryDto } from '@finmate/contracts';
import type { LedgerMetricsService } from '../../../common/ledger-metrics.service';
import { addDaysToDateOnly, dateOnlyToUtc } from '../../../common/date';
import { centsToMoney, percentOneDecimal as percentFromMoney } from '../../../common/money';
import type { BudgetsService } from '../../budgets/budgets.service';
import type { AccountsService } from '../../accounts/accounts.service';
import type { CategoriesService } from '../../categories/categories.service';
import type { TransactionsService } from '../../transactions/transactions.service';
import { daysInMonth } from '../../../domain/assistant/vn-date-range';
import {
  formatDateVi,
  formatPercentValue,
  formatSignedVndMoney,
  formatVndMoney,
  normalizeName,
  toWholeVndNumber,
  wholeVndToMoney,
} from './format';
import { defineTool, ToolError, type AnyToolDefinition, type ToolContext } from './types';

export interface FinanceToolDeps {
  ledger: Pick<LedgerMetricsService, 'summary' | 'categoryBreakdown'>;
  transactions: Pick<TransactionsService, 'list'>;
  accounts: Pick<AccountsService, 'list'>;
  categories: Pick<CategoriesService, 'list'>;
  budgets: Pick<BudgetsService, 'list'>;
}

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

function assertOrderedRange(
  fromDate: string,
  toDate: string,
  fromField = 'fromDate',
  toField = 'toDate',
): void {
  if (fromDate > toDate) {
    throw new ToolError(`${fromField} phải trước hoặc bằng ${toField}.`);
  }
}

function dateBounds(fromDate: string, toDate: string): { from: Date; toExclusive: Date } {
  return {
    from: dateOnlyToUtc(fromDate),
    toExclusive: dateOnlyToUtc(addDaysToDateOnly(toDate, 1)),
  };
}

export function findMatchingCategory(
  categories: CategoryDto[],
  name: string,
  kinds?: ReadonlyArray<'INCOME' | 'EXPENSE'>,
): CategoryDto | null {
  const pool = kinds ? categories.filter((category) => kinds.includes(category.kind)) : categories;
  const normalized = normalizeName(name);
  const exact = pool.find((category) => normalizeName(category.name) === normalized);
  if (exact) return exact;
  const partial = pool.find((category) => {
    const categoryName = normalizeName(category.name);
    return categoryName.includes(normalized) || normalized.includes(categoryName);
  });
  return partial ?? null;
}

async function resolveExpenseCategory(
  deps: FinanceToolDeps,
  userId: string,
  categoryName: string,
): Promise<CategoryDto> {
  const { data: categories } = await deps.categories.list(userId, { includeArchived: false });
  const match = findMatchingCategory(categories, categoryName, ['EXPENSE']);
  if (!match) {
    const available = categories
      .filter((category) => category.kind === 'EXPENSE')
      .map((category) => category.name)
      .join(', ');
    throw new ToolError(
      `Không tìm thấy danh mục chi tiêu "${categoryName}". Danh mục chi hiện có: ${available || 'chưa có'}.`,
    );
  }
  return match;
}

function validColor(color: string | null | undefined): string | undefined {
  return color && HEX_COLOR.test(color) ? color : undefined;
}

function changePercent(deltaCents: bigint, baselineCents: bigint): string | null {
  if (baselineCents <= 0n) return null;
  return percentFromMoney(deltaCents, baselineCents);
}

function describeChange(deltaCents: bigint, percent: string | null): string {
  if (deltaCents === 0n) return 'không đổi';
  const direction = deltaCents > 0n ? 'tăng' : 'giảm';
  const amount = formatVndMoney(centsToMoney(deltaCents < 0n ? -deltaCents : deltaCents));
  return percent !== null ? `${direction} ${amount} (${percent}%)` : `${direction} ${amount}`;
}

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

// ---------------------------------------------------------------------------
// get_spending_summary
// ---------------------------------------------------------------------------

function createGetSpendingSummaryTool(deps: FinanceToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_spending_summary',
    description:
      'Tổng hợp chi tiêu/thu nhập thật của người dùng trong một khoảng ngày bao gồm hai đầu (YYYY-MM-DD, múi giờ người dùng). Trả về totalExpense, totalIncome, net, transactionCount, topCategories. Có thể lọc theo tên danh mục chi tiêu (categoryName). Dùng cho câu hỏi tổng chi/tổng thu/tổng quan theo khoảng ngày; KHÔNG dùng thay cho get_transactions khi người dùng hỏi một số tiền/khoản cụ thể đã dùng làm gì (ví dụ "1 triệu dùng cho việc gì") — khi đó hãy gọi get_transactions với minAmount/maxAmount.',
    inputSchema: z.object({
      fromDate: dateOnlySchema.describe('Ngày bắt đầu, YYYY-MM-DD, tính cả ngày này.'),
      toDate: dateOnlySchema.describe('Ngày kết thúc, YYYY-MM-DD, tính cả ngày này.'),
      categoryName: z
        .string()
        .trim()
        .min(1)
        .max(60)
        .optional()
        .describe('Tên danh mục chi tiêu cần lọc (không bắt buộc).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang xem chi tiêu của bạn...',
    async execute(args, ctx) {
      assertOrderedRange(args.fromDate, args.toDate);
      const { from, toExclusive } = dateBounds(args.fromDate, args.toDate);

      let category: CategoryDto | null = null;
      if (args.categoryName) {
        category = await resolveExpenseCategory(deps, ctx.userId, args.categoryName);
      }

      const [summary, breakdown] = await Promise.all([
        category
          ? deps.ledger.summary(ctx.userId, from, toExclusive, undefined, category.id)
          : deps.ledger.summary(ctx.userId, from, toExclusive),
        category
          ? deps.ledger.categoryBreakdown(ctx.userId, from, toExclusive, undefined, category.id)
          : deps.ledger.categoryBreakdown(ctx.userId, from, toExclusive),
      ]);

      const topRows = breakdown
        .filter((row) => row.netExpenses > 0n)
        .sort((a, b) =>
          a.netExpenses === b.netExpenses ? 0 : a.netExpenses > b.netExpenses ? -1 : 1,
        )
        .slice(0, 5);
      const topCategories = topRows.map((row) => ({
        categoryName: row.category.name,
        amount: centsToMoney(row.netExpenses),
        sharePercent: percentFromMoney(row.netExpenses, summary.netExpenses),
      }));

      const totalExpense = centsToMoney(summary.netExpenses);
      const totalIncome = centsToMoney(summary.income);
      const net = centsToMoney(summary.netCashFlow);
      const categoryLabel = category ? category.name : undefined;
      const content = JSON.stringify({
        fromDate: args.fromDate,
        toDate: args.toDate,
        ...(categoryLabel ? { categoryName: categoryLabel } : {}),
        totalExpense,
        totalIncome,
        net,
        transactionCount: summary.transactionCount,
        topCategories,
      });

      const rangeText =
        args.fromDate === args.toDate
          ? formatDateVi(args.fromDate)
          : `${formatDateVi(args.fromDate)} – ${formatDateVi(args.toDate)}`;
      const fallbackText =
        summary.transactionCount === 0
          ? `Từ ${formatDateVi(args.fromDate)} đến ${formatDateVi(args.toDate)}${categoryLabel ? ` cho danh mục ${categoryLabel}` : ''}, bạn chưa có giao dịch nào được ghi nhận.`
          : `Từ ${formatDateVi(args.fromDate)} đến ${formatDateVi(args.toDate)}${categoryLabel ? ` cho danh mục ${categoryLabel}` : ''}: bạn đã chi ${formatVndMoney(totalExpense)}, thu ${formatVndMoney(totalIncome)} (${summary.transactionCount} giao dịch), chênh lệch ${formatSignedVndMoney(net)}.` +
            (topRows[0]
              ? ` Chi nhiều nhất: ${topRows[0].category.name} (${formatVndMoney(centsToMoney(topRows[0].netExpenses))}${topCategories[0]?.sharePercent ? `, ${topCategories[0].sharePercent}%` : ''}).`
              : '');

      const mood =
        summary.transactionCount === 0
          ? 'encouragement'
          : summary.netCashFlow < 0n
            ? 'warning'
            : 'happy';

      const chartPoints = topRows.map((row) => ({
        label: row.category.name,
        value: toWholeVndNumber(centsToMoney(row.netExpenses)),
        ...(validColor(row.category.color) ? { color: validColor(row.category.color)! } : {}),
      }));

      return {
        content,
        fallbackText,
        suggestedMood: mood,
        uiPayload: {
          summary_card: {
            title: categoryLabel ? `Chi tiêu ${categoryLabel}` : `Chi tiêu ${rangeText}`,
            fromDate: args.fromDate,
            toDate: args.toDate,
            totalExpense,
            totalIncome,
            net,
            transactionCount: summary.transactionCount,
          },
          ...(chartPoints.length > 0
            ? {
                chart_data: {
                  type: 'pie' as const,
                  title: categoryLabel ? `Cơ cấu ${categoryLabel}` : 'Chi tiêu theo danh mục',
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
// get_transactions
// ---------------------------------------------------------------------------

function createGetTransactionsTool(deps: FinanceToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_transactions',
    description:
      'Tra cứu danh sách giao dịch thật của người dùng (mới nhất trước), lọc theo khoảng ngày, loại giao dịch (INCOME/EXPENSE/REFUND), tên danh mục, từ khóa mô tả hoặc số tiền (minAmount/maxAmount, VND nguyên). Dùng khi người dùng hỏi "tiêu gì", "chi gì", "giao dịch gì", hỏi một số tiền cụ thể đã dùng làm gì (ví dụ "1 triệu dùng cho việc gì" → minAmount=1000000, maxAmount=1000000) hoặc muốn xem chi tiết.',
    inputSchema: z.object({
      fromDate: dateOnlySchema.optional().describe('Từ ngày YYYY-MM-DD (tính cả ngày này).'),
      toDate: dateOnlySchema.optional().describe('Đến ngày YYYY-MM-DD (tính cả ngày này).'),
      type: z.enum(['INCOME', 'EXPENSE', 'REFUND']).optional().describe('Loại giao dịch cần lọc.'),
      categoryName: z.string().trim().min(1).max(60).optional().describe('Tên danh mục cần lọc.'),
      keyword: z
        .string()
        .trim()
        .min(2)
        .max(100)
        .optional()
        .describe('Từ khóa trong mô tả/ghi chú giao dịch.'),
      minAmount: z
        .number()
        .int()
        .min(0)
        .max(Number.MAX_SAFE_INTEGER)
        .optional()
        .describe('Số tiền tối thiểu (VND, số nguyên). Ví dụ 1000000.'),
      maxAmount: z
        .number()
        .int()
        .min(0)
        .max(Number.MAX_SAFE_INTEGER)
        .optional()
        .describe('Số tiền tối đa (VND, số nguyên). Đặt bằng minAmount để lọc đúng một số tiền.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(20)
        .optional()
        .describe('Số giao dịch tối đa trả về (mặc định 5, tối đa 20).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang tra cứu giao dịch...',
    async execute(args, ctx) {
      if (args.fromDate && args.toDate) {
        assertOrderedRange(args.fromDate, args.toDate);
      }
      if (
        args.minAmount !== undefined &&
        args.maxAmount !== undefined &&
        args.minAmount > args.maxAmount
      ) {
        throw new ToolError('minAmount phải nhỏ hơn hoặc bằng maxAmount.');
      }

      const minAmount = args.minAmount !== undefined ? wholeVndToMoney(args.minAmount) : undefined;
      const maxAmount = args.maxAmount !== undefined ? wholeVndToMoney(args.maxAmount) : undefined;

      let categoryId: string | undefined;
      let categoryLabel: string | undefined;
      if (args.categoryName) {
        const { data: categories } = await deps.categories.list(ctx.userId, {
          includeArchived: false,
        });
        const match = findMatchingCategory(categories, args.categoryName);
        if (!match) {
          throw new ToolError(`Không tìm thấy danh mục "${args.categoryName}".`);
        }
        categoryId = match.id;
        categoryLabel = match.name;
      }

      const limit = args.limit ?? 5;
      const result = await deps.transactions.list(ctx.userId, {
        page: 1,
        pageSize: limit,
        sort: 'date_desc',
        ...(args.fromDate ? { from: args.fromDate } : {}),
        ...(args.toDate ? { to: args.toDate } : {}),
        ...(args.type ? { type: args.type } : {}),
        ...(categoryId ? { categoryId } : {}),
        ...(args.keyword ? { search: args.keyword } : {}),
        ...(minAmount !== undefined ? { minAmount } : {}),
        ...(maxAmount !== undefined ? { maxAmount } : {}),
      });

      const transactions = result.data.map((transaction) => ({
        date: transaction.transactionDate,
        type: transaction.type,
        amount: transaction.amount,
        description: transaction.description,
        categoryName: transaction.category.name,
        accountName: transaction.account.name,
      }));

      const content = JSON.stringify({
        fromDate: args.fromDate ?? null,
        toDate: args.toDate ?? null,
        ...(args.type ? { type: args.type } : {}),
        ...(categoryLabel ? { categoryName: categoryLabel } : {}),
        ...(args.keyword ? { keyword: args.keyword } : {}),
        ...(minAmount !== undefined ? { minAmount } : {}),
        ...(maxAmount !== undefined ? { maxAmount } : {}),
        totalMatching: result.meta.total,
        transactions,
      });

      const filterParts: string[] = [];
      if (args.fromDate && args.toDate) {
        filterParts.push(`từ ${formatDateVi(args.fromDate)} đến ${formatDateVi(args.toDate)}`);
      } else if (args.fromDate) {
        filterParts.push(`từ ${formatDateVi(args.fromDate)}`);
      } else if (args.toDate) {
        filterParts.push(`đến ${formatDateVi(args.toDate)}`);
      }
      if (args.type) {
        const typeLabel =
          args.type === 'INCOME'
            ? 'khoản thu'
            : args.type === 'REFUND'
              ? 'khoản hoàn'
              : 'khoản chi';
        filterParts.push(`loại ${typeLabel}`);
      }
      if (categoryLabel) filterParts.push(`danh mục ${categoryLabel}`);
      if (args.keyword) filterParts.push(`từ khóa "${args.keyword}"`);
      if (minAmount !== undefined && maxAmount !== undefined && args.minAmount === args.maxAmount) {
        filterParts.push(`số tiền đúng ${formatVndMoney(minAmount)}`);
      } else {
        if (minAmount !== undefined) filterParts.push(`số tiền từ ${formatVndMoney(minAmount)}`);
        if (maxAmount !== undefined) filterParts.push(`số tiền đến ${formatVndMoney(maxAmount)}`);
      }
      const filterSummary = filterParts.join(', ');

      let fallbackText: string;
      if (transactions.length === 0) {
        fallbackText = `Không tìm thấy giao dịch nào phù hợp${filterSummary ? ` (${filterSummary})` : ''}.`;
      } else {
        const typeLabel = (type: string) =>
          type === 'INCOME' ? 'Thu' : type === 'REFUND' ? 'Hoàn' : 'Chi';
        const lines = transactions.map(
          (transaction) =>
            `• ${formatDateVi(transaction.date)} — ${transaction.description}: ${typeLabel(
              transaction.type,
            )} ${formatVndMoney(transaction.amount)} (${transaction.categoryName})`,
        );
        fallbackText = `Tìm thấy ${result.meta.total} giao dịch phù hợp${filterSummary ? ` (${filterSummary})` : ''}${result.meta.total > transactions.length ? `, hiển thị ${transactions.length} giao dịch mới nhất` : ''}:\n${lines.join('\n')}`;
      }

      return {
        content,
        fallbackText,
        suggestedMood: transactions.length > 0 ? 'happy' : 'encouragement',
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_account_balances
// ---------------------------------------------------------------------------

function createGetAccountBalancesTool(deps: FinanceToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_account_balances',
    description:
      'Lấy số dư hiện tại của tất cả tài khoản đang hoạt động cùng tổng số dư và số dư khả dụng (không gồm tài khoản tiết kiệm). Dùng khi người dùng hỏi số dư, tài khoản, còn bao nhiêu tiền.',
    inputSchema: z.object({}),
    level: 'L0',
    statusMessage: 'Milo đang kiểm tra số dư tài khoản...',
    async execute(_args, ctx: ToolContext) {
      const result = await deps.accounts.list(ctx.userId, { includeArchived: false });
      const accounts = result.data.map((account) => ({
        name: account.name,
        type: account.type,
        balance: account.balance,
        isArchived: account.isArchived,
      }));
      const content = JSON.stringify({
        accounts,
        totalBalance: result.summary.totalBalance,
        liquidBalance: result.summary.liquidBalance,
      });

      if (accounts.length === 0) {
        return {
          content,
          fallbackText:
            'Bạn chưa có tài khoản nào đang hoạt động. Hãy tạo tài khoản để Milo theo dõi số dư giúp bạn nhé!',
          suggestedMood: 'encouragement',
        };
      }

      const lines = accounts.map(
        (account) => `• ${account.name} (${account.type}): ${formatVndMoney(account.balance)}`,
      );
      const fallbackText =
        `Số dư hiện tại của bạn: tổng ${formatVndMoney(result.summary.totalBalance)}, khả dụng ${formatVndMoney(result.summary.liquidBalance)}.\n` +
        lines.join('\n');

      const totalCents = toWholeVndNumber(result.summary.totalBalance);
      const liquidCents = toWholeVndNumber(result.summary.liquidBalance);
      const chartPoints = accounts
        .map((account) => ({
          label: account.name,
          value: toWholeVndNumber(account.balance),
        }))
        .filter((point) => point.value > 0);

      return {
        content,
        fallbackText,
        suggestedMood: totalCents < 0 || liquidCents < 0 ? 'warning' : 'happy',
        ...(accounts.length > 1 && chartPoints.length > 0
          ? {
              uiPayload: {
                chart_data: {
                  type: 'pie' as const,
                  title: 'Phân bổ số dư tài khoản',
                  data: chartPoints,
                },
              },
            }
          : {}),
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_budget_status
// ---------------------------------------------------------------------------

export const BUDGET_STATUS_LABEL: Record<string, string> = {
  OK: 'ổn định',
  WARNING: 'sắp chạm giới hạn',
  OVER: 'vượt ngân sách',
};

function createGetBudgetStatusTool(deps: FinanceToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_budget_status',
    description:
      'Xem ngân sách tháng (mặc định tháng hiện tại) cùng mức đã dùng/còn lại/tỷ lệ sử dụng và trạng thái OK/WARNING/OVER. Dùng khi người dùng hỏi ngân sách, hạn mức chi tiêu.',
    inputSchema: z.object({
      month: monthSchema.optional().describe('Tháng dạng YYYY-MM; bỏ trống để lấy tháng hiện tại.'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang kiểm tra ngân sách...',
    async execute(args, ctx) {
      const monthKey = args.month ?? ctx.todayLocal.slice(0, 7);
      const year = Number(monthKey.slice(0, 4));
      const month = Number(monthKey.slice(5, 7));
      const monthLabel = `${pad2(month)}/${year}`;
      const result = await deps.budgets.list(ctx.userId, { year, month });
      const summary = result.summary;
      const budget = result.data[0];

      if (!summary || !budget) {
        return {
          content: JSON.stringify({ month: monthKey, hasBudget: false, items: [] }),
          fallbackText: `Tháng ${monthLabel} bạn chưa thiết lập ngân sách. Khi có ngân sách, Milo sẽ giúp bạn theo dõi mức sử dụng nhé!`,
          suggestedMood: 'encouragement',
        };
      }

      const items = budget.items.map((item) => ({
        categoryName: item.category.name,
        plannedAmount: item.plannedAmount,
        actualAmount: item.actualAmount,
        remaining: item.remaining,
        utilizationPercent: item.utilizationPercent,
        status: item.status,
      }));

      const content = JSON.stringify({
        month: monthKey,
        hasBudget: true,
        totals: {
          planned: summary.planned,
          actual: summary.actual,
          remaining: summary.remaining,
          utilizationPercent: summary.utilizationPercent,
          status: summary.status,
        },
        unbudgetedNetExpenses: summary.unbudgetedNetExpenses,
        items,
      });

      const statusLabel = BUDGET_STATUS_LABEL[summary.status] ?? summary.status;
      const notable = items
        .filter((item) => item.status !== 'OK')
        .slice(0, 3)
        .map(
          (item) =>
            `${item.categoryName} ${formatPercentValue(item.utilizationPercent)} (${BUDGET_STATUS_LABEL[item.status] ?? item.status})`,
        );
      const fallbackText =
        `Ngân sách tháng ${monthLabel}: đã dùng ${formatVndMoney(summary.actual)} / ${formatVndMoney(summary.planned)} (${formatPercentValue(summary.utilizationPercent)}), còn lại ${formatVndMoney(summary.remaining)} — ${statusLabel}.` +
        (notable.length > 0 ? ` Đáng chú ý: ${notable.join('; ')}.` : '');

      const suggestedMood =
        summary.status === 'OVER'
          ? 'sad'
          : summary.status === 'WARNING'
            ? 'warning'
            : 'encouragement';

      const fromDate = `${monthKey}-01`;
      const toDate = `${monthKey}-${pad2(daysInMonth(year, month))}`;
      const chartData = items.slice(0, 6).map((item) => ({
        label: item.categoryName,
        value: toWholeVndNumber(item.plannedAmount),
        secondaryValue: toWholeVndNumber(item.actualAmount),
      }));

      return {
        content,
        fallbackText,
        suggestedMood,
        uiPayload: {
          summary_card: {
            title: `Ngân sách tháng ${monthLabel}`,
            fromDate,
            toDate,
            budgetProgress: {
              planned: summary.planned,
              actual: summary.actual,
              remaining: summary.remaining,
              utilizationPercent: summary.utilizationPercent,
              status: summary.status,
            },
          },
          ...(chartData.length > 0
            ? {
                chart_data: {
                  type: 'bar' as const,
                  title: 'Ngân sách theo danh mục',
                  seriesLabels: ['Kế hoạch', 'Thực tế'] as [string, string],
                  data: chartData,
                },
              }
            : {}),
        },
      };
    },
  });
}

// ---------------------------------------------------------------------------
// compare_periods
// ---------------------------------------------------------------------------

function createComparePeriodsTool(deps: FinanceToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'compare_periods',
    description:
      'So sánh chi tiêu, thu nhập và thay đổi theo danh mục giữa hai khoảng ngày bao gồm hai đầu. periodA là kỳ hiện tại/gần đây, periodB là kỳ gốc để so sánh (ví dụ tháng này so với tháng trước). Tỷ lệ phần trăm do hệ thống tính chính xác.',
    inputSchema: z.object({
      periodAFrom: dateOnlySchema.describe('Kỳ A (kỳ này) từ ngày YYYY-MM-DD.'),
      periodATo: dateOnlySchema.describe('Kỳ A (kỳ này) đến ngày YYYY-MM-DD.'),
      periodBFrom: dateOnlySchema.describe('Kỳ B (kỳ gốc) từ ngày YYYY-MM-DD.'),
      periodBTo: dateOnlySchema.describe('Kỳ B (kỳ gốc) đến ngày YYYY-MM-DD.'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang so sánh hai giai đoạn...',
    async execute(args, ctx) {
      assertOrderedRange(args.periodAFrom, args.periodATo, 'periodAFrom', 'periodATo');
      assertOrderedRange(args.periodBFrom, args.periodBTo, 'periodBFrom', 'periodBTo');

      const boundsA = dateBounds(args.periodAFrom, args.periodATo);
      const boundsB = dateBounds(args.periodBFrom, args.periodBTo);
      const [summaryA, breakdownA, summaryB, breakdownB] = await Promise.all([
        deps.ledger.summary(ctx.userId, boundsA.from, boundsA.toExclusive),
        deps.ledger.categoryBreakdown(ctx.userId, boundsA.from, boundsA.toExclusive),
        deps.ledger.summary(ctx.userId, boundsB.from, boundsB.toExclusive),
        deps.ledger.categoryBreakdown(ctx.userId, boundsB.from, boundsB.toExclusive),
      ]);

      const expenseDelta = summaryA.netExpenses - summaryB.netExpenses;
      const incomeDelta = summaryA.income - summaryB.income;
      const netDelta = summaryA.netCashFlow - summaryB.netCashFlow;
      const expensePercent = changePercent(expenseDelta, summaryB.netExpenses);
      const incomePercent = changePercent(incomeDelta, summaryB.income);
      const netPercent = changePercent(netDelta, summaryB.netCashFlow);

      const byCategory = new Map<
        string,
        { categoryName: string; a: bigint; b: bigint; color?: string }
      >();
      for (const row of breakdownA) {
        byCategory.set(row.category.id, {
          categoryName: row.category.name,
          a: row.netExpenses,
          b: 0n,
          ...(validColor(row.category.color) ? { color: validColor(row.category.color)! } : {}),
        });
      }
      for (const row of breakdownB) {
        const existing = byCategory.get(row.category.id);
        if (existing) existing.b = row.netExpenses;
        else
          byCategory.set(row.category.id, {
            categoryName: row.category.name,
            a: 0n,
            b: row.netExpenses,
            ...(validColor(row.category.color) ? { color: validColor(row.category.color)! } : {}),
          });
      }
      const categoryChanges = [...byCategory.values()]
        .map((row) => {
          const delta = row.a - row.b;
          return {
            categoryName: row.categoryName,
            periodAAmount: centsToMoney(row.a),
            periodBAmount: centsToMoney(row.b),
            change: centsToMoney(delta),
            changePercent: changePercent(delta, row.b),
            ...(row.color ? { color: row.color } : {}),
            _delta: delta,
          };
        })
        .filter((row) => row._delta !== 0n)
        .sort((a, b) => {
          const absA = a._delta < 0n ? -a._delta : a._delta;
          const absB = b._delta < 0n ? -b._delta : b._delta;
          if (absA === absB) return a.categoryName.localeCompare(b.categoryName);
          return absA > absB ? -1 : 1;
        })
        .slice(0, 6)
        .map(({ _delta, ...row }) => row);

      const content = JSON.stringify({
        periodA: {
          fromDate: args.periodAFrom,
          toDate: args.periodATo,
          totalExpense: centsToMoney(summaryA.netExpenses),
          totalIncome: centsToMoney(summaryA.income),
          net: centsToMoney(summaryA.netCashFlow),
          transactionCount: summaryA.transactionCount,
        },
        periodB: {
          fromDate: args.periodBFrom,
          toDate: args.periodBTo,
          totalExpense: centsToMoney(summaryB.netExpenses),
          totalIncome: centsToMoney(summaryB.income),
          net: centsToMoney(summaryB.netCashFlow),
          transactionCount: summaryB.transactionCount,
        },
        changes: {
          expense: centsToMoney(expenseDelta),
          expensePercent,
          income: centsToMoney(incomeDelta),
          incomePercent,
          net: centsToMoney(netDelta),
          netPercent,
        },
        categoryChanges,
      });

      const fallbackLines = [
        `So sánh ${formatDateVi(args.periodAFrom)}–${formatDateVi(args.periodATo)} với ${formatDateVi(args.periodBFrom)}–${formatDateVi(args.periodBTo)}:`,
        `• Chi tiêu: ${formatVndMoney(centsToMoney(summaryA.netExpenses))} so với ${formatVndMoney(centsToMoney(summaryB.netExpenses))} (${describeChange(expenseDelta, expensePercent)}).`,
        `• Thu nhập: ${formatVndMoney(centsToMoney(summaryA.income))} so với ${formatVndMoney(centsToMoney(summaryB.income))} (${describeChange(incomeDelta, incomePercent)}).`,
      ];
      if (categoryChanges[0]) {
        const top = categoryChanges[0];
        const topDelta = Math.round(Number(top.change) * 100);
        fallbackLines.push(
          `• Danh mục thay đổi nhiều nhất: ${top.categoryName} (${describeChange(
            BigInt(topDelta),
            top.changePercent,
          )}).`,
        );
      }
      const fallbackText = fallbackLines.join('\n');

      const suggestedMood =
        expenseDelta > 0n ? 'warning' : expenseDelta < 0n ? 'happy' : 'thinking';

      return {
        content,
        fallbackText,
        suggestedMood,
        uiPayload: {
          summary_card: {
            title: 'So sánh chi tiêu',
            fromDate: args.periodAFrom,
            toDate: args.periodATo,
            totalExpense: centsToMoney(summaryA.netExpenses),
            totalIncome: centsToMoney(summaryA.income),
            net: centsToMoney(summaryA.netCashFlow),
            transactionCount: summaryA.transactionCount,
          },
          chart_data: {
            type: 'bar',
            title: 'So sánh kỳ này và kỳ trước',
            seriesLabels: ['Kỳ này', 'Kỳ trước'],
            data: [
              {
                label: 'Chi tiêu',
                value: toWholeVndNumber(centsToMoney(summaryA.netExpenses)),
                secondaryValue: toWholeVndNumber(centsToMoney(summaryB.netExpenses)),
              },
              {
                label: 'Thu nhập',
                value: toWholeVndNumber(centsToMoney(summaryA.income)),
                secondaryValue: toWholeVndNumber(centsToMoney(summaryB.income)),
              },
            ],
          },
        },
      };
    },
  });
}

export function createFinanceTools(deps: FinanceToolDeps): AnyToolDefinition[] {
  return [
    createGetSpendingSummaryTool(deps),
    createGetTransactionsTool(deps),
    createGetAccountBalancesTool(deps),
    createGetBudgetStatusTool(deps),
    createComparePeriodsTool(deps),
  ];
}
