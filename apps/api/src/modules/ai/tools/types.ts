import type {
  AccountMatchWarning,
  CreateEventProposalPayload,
  CreateTransactionInput,
  CreateTransferInput,
  GoalContributionProposalPayload,
  MiloMood,
  RefundProposalPayload,
  SaveMemoryInput,
  UiPayload,
} from '@finmate/contracts';
import type { z } from 'zod';

export interface ToolContext {
  /** Always derived from the authenticated JWT, never from model output/request body. */
  userId: string;
  timezone: string;
  todayLocal: string;
  now: Date;
  /** Correlates tool error logs with the turn; never sent to the LLM. */
  requestId?: string;
}

/** A PENDING transaction proposal draft (L2 `propose_transaction(s)`). */
export interface TransactionProposalDraft {
  actionType: 'create_transaction';
  summaryVi: string;
  payload: CreateTransactionInput & { accountMatchWarning?: AccountMatchWarning };
}

/** A PENDING event proposal draft (L2 `propose_event`). */
export interface EventProposalDraft {
  actionType: 'create_event';
  summaryVi: string;
  payload: CreateEventProposalPayload;
}

/** A PENDING memory proposal draft (L2 `propose_memory`). */
export interface MemoryProposalDraft {
  actionType: 'create_memory';
  summaryVi: string;
  payload: SaveMemoryInput;
}

/** A PENDING wallet-to-wallet transfer draft (L2 `propose_transfer`). */
export interface TransferProposalDraft {
  actionType: 'create_transfer';
  summaryVi: string;
  payload: CreateTransferInput;
}

/** A PENDING savings fund contribution or withdrawal (L2 `propose_goal_contribution`). */
export interface GoalContributionProposalDraft {
  actionType: 'create_goal_contribution';
  summaryVi: string;
  payload: GoalContributionProposalPayload;
}

/** A PENDING refund of an existing expense (L2 `propose_refund`). */
export interface RefundProposalDraft {
  actionType: 'create_refund';
  summaryVi: string;
  payload: RefundProposalPayload;
}

/** A PENDING proposal draft an L2 tool hands to the orchestrator to persist. */
export type ToolProposalDraft =
  | TransactionProposalDraft
  | EventProposalDraft
  | MemoryProposalDraft
  | TransferProposalDraft
  | GoalContributionProposalDraft
  | RefundProposalDraft;

export interface ToolResult {
  /** JSON string fed back to the LLM as `<user_data>` tool data. */
  content: string;
  /** Deterministic Vietnamese answer used by the rules fallback / max-iteration safety net. */
  fallbackText: string;
  uiPayload?: UiPayload;
  suggestedMood?: MiloMood;
  /** Only set by L2 tools; the orchestrator persists it via ProposalService. */
  proposal?: ToolProposalDraft;
  /** L2 batch (`propose_transactions`): one PENDING proposal per item. */
  proposals?: ToolProposalDraft[];
}

export interface ToolDefinition<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  inputSchema: S;
  /** L0 reads, L1 computes/simulates without writing, L2 proposes a write the user confirms. */
  level: 'L0' | 'L1' | 'L2';
  /** Vietnamese progress text streamed via SSE `status` while this tool runs. */
  statusMessage: string;
  execute(args: z.infer<S>, ctx: ToolContext): Promise<ToolResult>;
}

/** Type-erased tool stored in the registry; args are validated before execute is called. */
export interface AnyToolDefinition {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  level: 'L0' | 'L1' | 'L2';
  statusMessage: string;
  execute(args: unknown, ctx: ToolContext): Promise<ToolResult>;
}

export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

export function defineTool<S extends z.ZodType>(definition: ToolDefinition<S>): AnyToolDefinition {
  return {
    name: definition.name,
    description: definition.description,
    inputSchema: definition.inputSchema,
    level: definition.level,
    statusMessage: definition.statusMessage,
    execute: (args, ctx) => definition.execute(args as z.infer<S>, ctx),
  };
}
