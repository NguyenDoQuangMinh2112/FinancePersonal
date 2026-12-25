import { Injectable, Logger } from '@nestjs/common';
import type { z } from 'zod';
import { LedgerMetricsService } from '../../common/ledger-metrics.service';
import { routeVnIntent } from '../../domain/assistant/vn-intent-router';
import type { LlmToolSpec } from './llm/types';
import { MemoryService } from './memory/memory.service';
import { compactToolSchema, zodToToolSchema } from './tool-schema';
import { toolExecutionErrorLog } from './tool-error-log';
import { createFinanceTools } from './tools/finance-tools';
import { createHolidayEventTools } from './tools/holiday-event-tools';
import { createInsightTools } from './tools/insight-tools';
import { createPlanningTools } from './tools/planning-tools';
import { createProposeEventTool } from './tools/propose-event';
import { createProposeMemoryTool } from './tools/propose-memory';
import { createRecurringTools } from './tools/recurring-tools';
import {
  createProposeTransactionTool,
  createProposeTransactionsTool,
} from './tools/propose-transaction';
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
import { DailyBudgetService } from '../daily-budget/daily-budget.service';
import { EventDraftsService } from '../event-drafts/event-drafts.service';
import { EventsHolidayService } from '../events/events-holiday.service';
import { EventsService } from '../events/events.service';
import { HolidayCatalogService } from '../events/holiday-catalog.service';
import { RecurringTransactionsService } from '../recurring-transactions/recurring-transactions.service';
import { ForecastService } from '../reporting/forecast.service';
import { ReportsService } from '../reporting/reports.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { ShoppingService } from '../shopping/shopping.service';
import { TransactionsService } from '../transactions/transactions.service';

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map(
      (issue) => `${issue.path.length > 0 ? issue.path.join('.') : 'arguments'}: ${issue.message}`,
    )
    .join('; ');
}

/**
 * Single registry for every Milo tool (L0 read-only, L1 simulate-only, L2 propose-only).
 * Owns Zod validation, deterministic Vietnamese validation errors returned to
 * the model for self-correction, and domain-routed dynamic tool selection so
 * only relevant tool schemas are sent to Groq/Gemini (Free Tier token savings).
 */
@Injectable()
export class ToolRegistryService {
  private readonly logger = new Logger(ToolRegistryService.name);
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
    reports: ReportsService,
    dailyBudget: DailyBudgetService,
    forecast: ForecastService,
    holidayCatalog: HolidayCatalogService,
    eventDrafts: EventDraftsService,
    recurring: RecurringTransactionsService,
    memories: MemoryService,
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
      ...createInsightTools({
        reports,
        forecast,
        events,
        dailyBudget,
        transactions,
        accounts,
        savingsGoals,
      }),
      ...createHolidayEventTools({ holidayCatalog, eventDrafts }),
      ...createRecurringTools({ recurring }),
      createProposeTransactionTool({ accounts, categories }),
      createProposeTransactionsTool({ accounts, categories }),
      createProposeEventTool({ events }),
      createProposeMemoryTool({ memories }),
    ];
    this.tools = new Map(all.map((tool) => [tool.name, tool]));
  }

  list(): AnyToolDefinition[] {
    return [...this.tools.values()];
  }

  get(name: string): AnyToolDefinition | undefined {
    return this.tools.get(name);
  }

  /** Tools of the domains `routeVnIntent` matched (capped; none for greetings), in registry order. */
  selectForIntent(message: string): AnyToolDefinition[] {
    const selected = new Set(routeVnIntent(message).toolNames);
    return this.list().filter((tool) => selected.has(tool.name));
  }

  toLlmTools(tools: AnyToolDefinition[] = this.list()): LlmToolSpec[] {
    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: compactToolSchema(zodToToolSchema(tool.inputSchema)),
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
      // One structured line for unexpected failures: tool name, error class/code and
      // requestId only — never args, financial content or the raw error message.
      this.logger.error(JSON.stringify(toolExecutionErrorLog(name, error, ctx.requestId)));
      // Never leak raw Prisma/DB errors (or PII) back to the model.
      throw new ToolError(`Công cụ ${name} không thể xử lý yêu cầu lúc này.`);
    }
  }
}
