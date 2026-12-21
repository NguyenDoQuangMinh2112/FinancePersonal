import { z } from 'zod';
import { MiloMoodSchema } from './milo';
import { ActionProposalSchema } from './proposal';

/** Server-sent events streamed from `POST /ai/chat/stream`. */
export const SseEventSchema = z.discriminatedUnion('event', [
  z.object({ event: z.literal('status'), data: z.object({ message: z.string() }) }),
  z.object({ event: z.literal('milo_mood'), data: z.object({ mood: MiloMoodSchema }) }),
  z.object({ event: z.literal('text_delta'), data: z.object({ delta: z.string() }) }),
  z.object({ event: z.literal('proposal'), data: ActionProposalSchema }),
  z.object({ event: z.literal('error'), data: z.object({ message: z.string() }) }),
  z.object({ event: z.literal('done'), data: z.object({ conversationId: z.uuid() }) }),
]);
export type SseEvent = z.infer<typeof SseEventSchema>;
