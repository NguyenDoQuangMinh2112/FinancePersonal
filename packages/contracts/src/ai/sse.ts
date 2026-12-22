import { z } from 'zod';
import { MiloMoodSchema } from './milo';
import { ActionProposalSchema } from './proposal';

/** Structured card + chart payload rendered inside a Milo chat reply. */
export const BudgetProgressSchema = z.object({
  planned: z.string(),
  actual: z.string(),
  remaining: z.string(),
  utilizationPercent: z.string().nullable(),
  status: z.enum(['OK', 'WARNING', 'OVER']),
});
export type BudgetProgress = z.infer<typeof BudgetProgressSchema>;

export const SummaryCardSchema = z.object({
  title: z.string(),
  fromDate: z.string(),
  toDate: z.string(),
  totalExpense: z.string().optional(),
  totalIncome: z.string().optional(),
  net: z.string().optional(),
  transactionCount: z.number().int().nonnegative().optional(),
  budgetProgress: BudgetProgressSchema.optional(),
});
export type SummaryCard = z.infer<typeof SummaryCardSchema>;

export const ChartDataPointSchema = z.object({
  label: z.string(),
  /** Whole VND amount (deterministic, computed server-side). */
  value: z.number(),
  secondaryValue: z.number().optional(),
  color: z.string().optional(),
});
export type ChartDataPoint = z.infer<typeof ChartDataPointSchema>;

export const ChartDataSchema = z.object({
  type: z.enum(['bar', 'pie']),
  title: z.string(),
  data: z.array(ChartDataPointSchema),
  seriesLabels: z.tuple([z.string(), z.string()]).optional(),
});
export type ChartData = z.infer<typeof ChartDataSchema>;

export const UiPayloadSchema = z.object({
  summary_card: SummaryCardSchema.optional(),
  chart_data: ChartDataSchema.optional(),
});
export type UiPayload = z.infer<typeof UiPayloadSchema>;

/** Server-sent events streamed from `POST /ai/chat/stream`. */
export const SseEventSchema = z.discriminatedUnion('event', [
  z.object({ event: z.literal('status'), data: z.object({ message: z.string() }) }),
  z.object({ event: z.literal('milo_mood'), data: z.object({ mood: MiloMoodSchema }) }),
  z.object({ event: z.literal('text_delta'), data: z.object({ delta: z.string() }) }),
  z.object({ event: z.literal('ui_payload'), data: UiPayloadSchema }),
  z.object({ event: z.literal('proposal'), data: ActionProposalSchema }),
  z.object({ event: z.literal('error'), data: z.object({ message: z.string() }) }),
  z.object({ event: z.literal('done'), data: z.object({ conversationId: z.uuid() }) }),
]);
export type SseEvent = z.infer<typeof SseEventSchema>;
