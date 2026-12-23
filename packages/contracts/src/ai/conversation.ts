import { MiloMoodSchema } from './milo';
import { ActionProposalSchema, proposalStatusSchema } from './proposal';
import { UiPayloadSchema } from './sse';
import { z } from 'zod';

export const AiMessageDtoSchema = z.object({
  id: z.uuid(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  miloMood: MiloMoodSchema.nullable(),
  proposalId: z.uuid().nullable().optional(),
  /** All proposals of the turn (several when one message listed several items). */
  proposalIds: z.array(z.uuid()).optional(),
  uiPayloads: z.array(UiPayloadSchema).default([]),
  createdAt: z.string(),
});
export type AiMessageDto = z.infer<typeof AiMessageDtoSchema>;

export const ProposalHistoryDtoSchema = ActionProposalSchema.extend({
  status: proposalStatusSchema,
});
export type ProposalHistoryDto = z.infer<typeof ProposalHistoryDtoSchema>;

export const ConversationDetailDtoSchema = z.object({
  id: z.uuid(),
  title: z.string().nullable(),
  messages: z.array(AiMessageDtoSchema),
  proposals: z.array(ProposalHistoryDtoSchema),
});
export type ConversationDetailDto = z.infer<typeof ConversationDetailDtoSchema>;

export const ConversationSummaryDtoSchema = z.object({
  id: z.uuid(),
  title: z.string().nullable(),
  updatedAt: z.string(),
});
export type ConversationSummaryDto = z.infer<typeof ConversationSummaryDtoSchema>;
