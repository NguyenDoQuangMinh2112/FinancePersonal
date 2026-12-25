import { z } from 'zod';
import { isoTimestampSchema } from '../events';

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
  /** The memory stops being used from this moment; left out or null = no end. */
  expiresAt: isoTimestampSchema.nullable().optional(),
});
export type SaveMemoryInput = z.infer<typeof saveMemorySchema>;

/** A `RULE` memory Milo's tools can apply themselves: this spending is paid from that account. */
export interface DefaultAccountRule {
  type: 'DEFAULT_ACCOUNT_FOR_CATEGORY';
  /** Lowercase, without diacritics. */
  categoryKeyword: string;
  accountKeyword: string;
}

export interface MemoryDto {
  id: string;
  key: string;
  value: string;
  category: MemoryCategory;
  source: MemorySource;
  consentAt: string;
  expiresAt: string | null;
  /** Set when Milo applies this `RULE` when it drafts a transaction. */
  defaultAccountRule: DefaultAccountRule | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryListResponse {
  data: MemoryDto[];
}
