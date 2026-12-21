import { z } from 'zod';

export const AI_CHAT_MAX_MESSAGE_LENGTH = 2000;

export const sendChatMessageSchema = z.object({
  conversationId: z.uuid().optional(),
  message: z.string().trim().min(1).max(AI_CHAT_MAX_MESSAGE_LENGTH),
});
export type SendChatMessageInput = z.infer<typeof sendChatMessageSchema>;
