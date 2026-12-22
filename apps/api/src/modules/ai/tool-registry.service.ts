import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { LedgerMetricsService } from '../../common/ledger-metrics.service';
import { extractAmountAndDate } from '../../domain/assistant/vn-expense-parser';
import { normalizeVnText } from '../../domain/assistant/vn-date-range';
import { hasVnAmountLookupIntent, hasVnLookupIntent } from '../../domain/assistant/vn-query-intent';
import type { LlmToolSpec } from './llm/types';
import { zodToToolSchema } from './tool-schema';
import { createFinanceTools } from './tools/finance-tools';
import { createPlanningTools } from './tools/planning-tools';
import { createProposeTransactionTool } from './tools/propose-transaction';
import {
  ToolError,
  type AnyToolDefinition,
  type ToolContext,
  type ToolResult,
} from './tools/types';
import { AccountsService } from '../accounts/accounts.service';
import { AnnualGoalsService } from '../annual-goals/annual-goals.service';
import { BudgetsService } from '../budgets/budgets.service';
import { CategoriesService } from '../categories/categories.service';
import { EventsHolidayService } from '../events/events-holiday.service';
import { EventsService } from '../events/events.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { ShoppingService } from '../shopping/shopping.service';
import { TransactionsService } from '../transactions/transactions.service';

type ToolGroup = 'core' | 'lookup' | 'budget' | 'compare' | 'planning' | 'transaction';

const GROUP_TOOLS: Record<ToolGroup, readonly string[]> = {
  core: ['get_spending_summary', 'get_transactions', 'get_account_balances'],
  lookup: ['get_transactions'],
  budget: ['get_budget_status', 'estimate_purchase_impact'],
  compare: ['compare_periods'],
  planning: [
    'get_savings_goals',
    'get_annual_goals',
    'get_upcoming_events',
    'get_upcoming_holidays',
    'get_shopping_list',
  ],
  transaction: ['propose_transaction'],
};

const FINANCE_PHRASES = [
  'chi tieu',
  'tieu',
  'chi bao nhieu',
  'chi gi',
  'tieu gi',
  'thu nhap',
  'thu bao nhieu',
  'tong chi',
  'tong thu',
  'so du',
  'tai khoan',
  'bao nhieu',
  'giao dich',
  'thong ke',
  'bao cao',
  'gan day',
  'hom nay',
  'hom qua',
  'tuan',
  'thang',
  'ngay truoc',
  'ngay qua',
];

const COMPARE_PHRASES = [
  'so sanh',
  'so voi',
  'nhieu hon',
  'it hon',
  'cao hon',
  'thap hon',
  'tang hay giam',
  'tang bao nhieu',
  'giam bao nhieu',
  'chenh lech',
];

const BUDGET_PHRASES = ['ngan sach', 'han muc', 'ke hoach chi', 'vuot chi', 'tran chi tieu'];

const ESTIMATE_PHRASES = [
  'neu mua',
  'anh huong',
  'uoc tinh',
  'du bao',
  'co nen mua',
  'mua duoc khong',
];

const PLANNING_PHRASES = [
  'tiet kiem',
  'muc tieu',
  'ke hoach nam',
  'muc tieu nam',
  'su kien',
  'sinh nhat',
  'ky niem',
  'sap toi',
  'sap den',
  'lich',
  'hoa don sap',
  'nhac no',
  'mua sam',
  'danh sach mua',
  'can mua',
  'mua gi',
  'shopping',
  'uu tien',
  'ngay le',
  'le',
  'tet',
  'noel',
  'giang sinh',
  'trung thu',
  'valentine',
  'hung vuong',
  'vu lan',
  'doan ngo',
  'ong tao',
  'phu nu',
  'quoc khanh',
  'giao thua',
];

const GREETING_PHRASES = [
  'xin chao',
  'chao milo',
  'chao ban',
  'chao',
  'hello',
  'hi',
  'hey',
  'alo',
  'milo oi',
];

function hasPhrase(normalized: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?![a-z0-9])`).test(normalized);
}

function hasAnyPhrase(normalized: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) => hasPhrase(normalized, phrase));
}

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map(
      (issue) => `${issue.path.length > 0 ? issue.path.join('.') : 'arguments'}: ${issue.message}`,
    )
    .join('; ');
}

/**
 * Single registry for every Milo tool (L0 read-only + L2 propose-only).
 * Owns Zod validation, deterministic Vietnamese validation errors returned to
 * the model for self-correction, and intent-based dynamic tool selection so
 * only relevant tool schemas are sent to Groq/Gemini (Free Tier token savings).
 */
@Injectable()
export class ToolRegistryService {
  private readonly tools: Map<string, AnyToolDefinition>;

  constructor(
    ledger: LedgerMetricsService,
    transactions: TransactionsService,
    accounts: AccountsService,
    categories: CategoriesService,
    budgets: BudgetsService,
    savingsGoals: SavingsGoalsService,
    annualGoals: AnnualGoalsService,
    events: EventsService,
    eventsHoliday: EventsHolidayService,
    shopping: ShoppingService,
  ) {
    const all: AnyToolDefinition[] = [
      ...createFinanceTools({ ledger, transactions, accounts, categories, budgets }),
      ...createPlanningTools({
        savingsGoals,
        annualGoals,
        events,
        eventsHoliday,
        shopping,
        accounts,
        budgets,
        categories,
      }),
      createProposeTransactionTool({ accounts, categories }),
    ];
    this.tools = new Map(all.map((tool) => [tool.name, tool]));
  }

  list(): AnyToolDefinition[] {
    return [...this.tools.values()];
  }

  get(name: string): AnyToolDefinition | undefined {
    return this.tools.get(name);
  }

  /**
   * Dynamic Tool Selection by intent group: always includes the three core
   * finance lookups for finance questions, narrows amount-specific lookup
   * questions ("1 triệu tôi dùng cho việc gì") to `get_transactions`, adds
   * budget/compare/planning groups when their keywords appear, and only adds
   * `propose_transaction` when the message carries a single parsable amount
   * without lookup/estimate intent. Unrecognized finance questions get every
   * tool (safe default); pure greetings get none.
   */
  selectForIntent(message: string): AnyToolDefinition[] {
    const normalized = normalizeVnText(message);
    const hasAmount = extractAmountAndDate(message) !== null;
    const isLookupIntent = hasVnLookupIntent(normalized);
    const isAmountLookup = hasAmount && hasVnAmountLookupIntent(normalized);
    const isEstimate = hasAnyPhrase(normalized, ESTIMATE_PHRASES);
    const groups = new Set<ToolGroup>();

    if (hasAnyPhrase(normalized, FINANCE_PHRASES) && !isAmountLookup) groups.add('core');
    if (isAmountLookup) groups.add('lookup');
    if (hasAmount && !isLookupIntent && !isEstimate) groups.add('transaction');
    if (hasAnyPhrase(normalized, COMPARE_PHRASES)) {
      groups.add('compare');
      groups.add('core');
    }
    if (hasAnyPhrase(normalized, BUDGET_PHRASES) || isEstimate) {
      groups.add('budget');
    }
    if (hasAnyPhrase(normalized, PLANNING_PHRASES)) groups.add('planning');

    if (groups.size === 0) {
      return hasAnyPhrase(normalized, GREETING_PHRASES) ? [] : this.list();
    }

    const selected = new Set<string>();
    for (const group of groups) {
      for (const name of GROUP_TOOLS[group]) selected.add(name);
    }
    return this.list().filter((tool) => selected.has(tool.name));
  }

  toLlmTools(tools: AnyToolDefinition[] = this.list()): LlmToolSpec[] {
    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: zodToToolSchema(tool.inputSchema),
    }));
  }

  async execute(name: string, rawArgs: unknown, ctx: ToolContext): Promise<ToolResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new ToolError(
        `Công cụ "${name}" không tồn tại. Các công cụ khả dụng: ${[...this.tools.keys()].join(', ')}.`,
      );
    }
    const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      throw new ToolError(`Tham số không hợp lệ cho ${name}: ${formatZodIssues(parsed.error)}`);
    }
    try {
      return await tool.execute(parsed.data, ctx);
    } catch (error) {
      if (error instanceof ToolError) throw error;
      // Never leak raw Prisma/DB errors (or PII) back to the model.
      throw new ToolError(`Công cụ ${name} không thể xử lý yêu cầu lúc này.`);
    }
  }
}
