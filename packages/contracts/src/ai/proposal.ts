import { z } from 'zod';
import { isoTimestampSchema } from '../events';
import { createTransactionSchema } from '../transactions';

/** L2-approval action proposals the Milo AI agent can create (docs: finmate_ai_agent_architecture_v2_0.md). */

export const ACTION_TYPES = ['create_transaction'] as const;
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

/** Optional edits the user made on the proposal card before clicking "Lưu". */
export const approveProposalSchema = z.object({
  payload: createTransactionSchema.partial().optional(),
});
export type ApproveProposalInput = z.infer<typeof approveProposalSchema>;
