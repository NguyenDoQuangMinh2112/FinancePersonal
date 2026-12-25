import { z } from 'zod';

/** What Milo remembers about a user, always with their consent (`/ai/memories`). */

export const MEMORY_CATEGORIES = ['PREFERENCE', 'RULE', 'GOAL_CONTEXT', 'HABIT'] as const;
export const memoryCategorySchema = z.enum(MEMORY_CATEGORIES);
export type MemoryCategory = z.infer<typeof memoryCategorySchema>;

export const MEMORY_SOURCES = ['USER_EXPLICIT', 'ASSISTANT_CONFIRMED'] as const;
export type MemorySource = (typeof MEMORY_SOURCES)[number];

export const MEMORY_KEY_MAX_CHARS = 80;
/** Short on purpose: up to 8 memories ride along with every Milo prompt. */
export const MEMORY_VALUE_MAX_CHARS = 300;
export const MAX_MEMORIES_PER_USER = 200;

/** One line: a memory becomes one line of Milo's prompt. */
const singleLine = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(max));

/** Body for `PUT /ai/memories`; saving an existing `key` replaces that memory. */
export const saveMemorySchema = z.object({
  key: singleLine(MEMORY_KEY_MAX_CHARS),
  value: singleLine(MEMORY_VALUE_MAX_CHARS),
  category: memoryCategorySchema.default('PREFERENCE'),
});
export type SaveMemoryInput = z.infer<typeof saveMemorySchema>;

export interface MemoryDto {
  id: string;
  key: string;
  value: string;
  category: MemoryCategory;
  source: MemorySource;
  consentAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryListResponse {
  data: MemoryDto[];
}
