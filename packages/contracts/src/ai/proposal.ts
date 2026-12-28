import { z } from 'zod';
import { eventCategorySchema, isoTimestampSchema } from '../events';
import { createContributionSchema } from '../goals';
import { nonNegativeMoneyInputSchema } from '../money';
import { createRefundSchema } from '../transactions';

/** L2-approval action proposals the Milo AI agent can create (docs: finmate_ai_agent_architecture_v2_0.md). */

export const ACTION_TYPES = [
  'create_transaction',
  'create_event',
  'create_memory',
  'create_transfer',
  'create_goal_contribution',
  'create_refund',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];
export const actionTypeSchema = z.enum(ACTION_TYPES);

export const PROPOSAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'FAILED'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];
export const proposalStatusSchema = z.enum(PROPOSAL_STATUSES);

/** Sent to the web client inside the `proposal` SSE event. */
export const ActionProposalSchema = z.object({
  proposalId: z.uuid(),
  actionType: actionTypeSchema,
  summaryVi: z.string(),
  payload: z.record(z.string(), z.unknown()),
  expiresAt: isoTimestampSchema,
});
export type ActionProposalDto = z.infer<typeof ActionProposalSchema>;

/**
 * In a `create_transaction` payload when the wallet the user named is not one of theirs (or fits
 * several): the payload's account is only a stand-in to change. Dropped when the user approves.
 */
export const accountMatchWarningSchema = z.object({
  requestedAccountName: z.string(),
  /** Every active account, or the ones the name fits when `ambiguous`. */
  availableAccountNames: z.array(z.string()),
  reason: z.enum(['not_found', 'ambiguous']),
});
export type AccountMatchWarning = z.infer<typeof accountMatchWarningSchema>;

/**
 * Payload of an L2 `create_event` proposal: a single all-day calendar event.
 * `date` is a local `YYYY-MM-DD` day; `estimatedCost` is the planned budget
 * (canonical 2-decimal money string, default "0.00").
 */
export const createEventProposalPayloadSchema = z.object({
  title: z.string().trim().min(1).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date in YYYY-MM-DD format'),
  category: eventCategorySchema.default('OTHER'),
  estimatedCost: nonNegativeMoneyInputSchema.default('0'),
  notes: z.string().max(2000).nullable().optional(),
  checklist: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
});
export type CreateEventProposalPayload = z.infer<typeof createEventProposalPayloadSchema>;

/** Payload of an L2 `create_goal_contribution` proposal: the fund plus the usual contribution. */
export const goalContributionProposalPayloadSchema = z.intersection(
  z.object({ goalId: z.uuid() }),
  createContributionSchema,
);
export type GoalContributionProposalPayload = z.infer<typeof goalContributionProposalPayloadSchema>;

/** Payload of an L2 `create_refund` proposal: the refunded expense plus the usual refund. */
export const refundProposalPayloadSchema = createRefundSchema.extend({ transactionId: z.uuid() });
export type RefundProposalPayload = z.infer<typeof refundProposalPayloadSchema>;

/**
 * Optional edits the user made on the proposal card before clicking "Lưu".
 * The payload shape depends on the proposal's `actionType` (a transaction, an
 * event or a memory), so it is accepted as a loose record here and re-validated on the
 * server with that action's own schema before anything is written.
 */
export const approveProposalSchema = z.object({
  payload: z.record(z.string(), z.unknown()).optional(),
});
export type ApproveProposalInput = z.infer<typeof approveProposalSchema>;
