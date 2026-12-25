import { normalizeVnText } from './vn-date-range';

/** Keyword ranking of saved memories, used when no embeddings are available. Pure. */

/** Words that say nothing about the topic of a Vietnamese question. */
const STOP_WORDS = new Set(
  'toi minh ban milo la va co cho cua thi ma nay do gi nao bao nhieu the khong duoc nhe giup voi'.split(
    ' ',
  ),
);

function keywords(text: string): Set<string> {
  const words = normalizeVnText(text).split(/[^a-z0-9]+/);
  return new Set(words.filter((word) => word.length > 1 && !STOP_WORDS.has(word)));
}

/** How many of the message's words a memory shares, diacritics ignored. */
export function keywordScore(message: string, memory: string): number {
  const wanted = keywords(message);
  return [...keywords(memory)].filter((word) => wanted.has(word)).length;
}

/** The `limit` best-scored items; equal scores keep their order (callers pass newest first). */
export function topByScore<T>(items: readonly T[], score: (item: T) => number, limit: number): T[] {
  return items
    .map((item) => ({ item, score: score(item) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item }) => item);
}
