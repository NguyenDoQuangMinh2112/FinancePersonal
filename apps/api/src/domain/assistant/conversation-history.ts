import { defangUserData } from './user-data-fence';

/** The slice of a saved conversation that goes back to the LLM. Pure: no Nest/Prisma imports. */

export interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export const HISTORY_MAX_MESSAGES = 6;
export const HISTORY_MAX_TOKENS = 600;

/** Rough average for Vietnamese text; good enough for a budget, not for billing. */
const CHARS_PER_TOKEN = 3.5;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

function truncateToTokens(text: string, maxTokens: number): string {
  const maxChars = Math.max(0, Math.floor(maxTokens * CHARS_PER_TOKEN) - 1);
  // A cut inside a surrogate pair would leave half an emoji, which is invalid UTF-8.
  return `${text.slice(0, maxChars).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

/**
 * The newest messages that fit the budget, oldest first (as `messages` are given). Older ones are
 * dropped whole; only a newest message that is over the budget on its own gets cut short.
 */
export function trimConversationHistory(
  messages: readonly HistoryMessage[],
  maxTokens = HISTORY_MAX_TOKENS,
): HistoryMessage[] {
  const kept: HistoryMessage[] = [];
  let left = maxTokens;
  for (const { role, content } of messages.slice(-HISTORY_MAX_MESSAGES).reverse()) {
    const text = defangUserData(content.trim());
    if (!text) continue;
    const tokens = estimateTokens(text);
    if (tokens > left) {
      if (kept.length === 0) kept.push({ role, content: truncateToTokens(text, left) });
      break;
    }
    kept.unshift({ role, content: text });
    left -= tokens;
  }
  return kept;
}
