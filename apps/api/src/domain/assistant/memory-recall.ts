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

/**
 * A memory further than this from the message (cosine distance, 0 = same meaning) is not about it.
 * shortcut: one value for every embedding model; measure it again if CLOUDFLARE_EMBEDDING_MODEL
 * moves away from bge-m3.
 */
export const MEMORY_MAX_COSINE_DISTANCE = 0.55;

/**
 * The memories close enough to the message, nearest first. A `RULE` that shares words with the
 * message goes in ahead of them, whatever its distance: a missed rule is worse than a spare line.
 */
export function pickRelevantMemories<T extends { key: string; category: string }>(
  nearest: ReadonlyArray<{ memory: T; distance: number }>,
  all: readonly T[],
  score: (memory: T) => number,
  limit: number,
): T[] {
  const rules = topByScore(
    all.filter((memory) => memory.category === 'RULE' && score(memory) > 0),
    score,
    Math.ceil(limit / 2),
  );
  const close = nearest
    .filter(({ distance }) => distance <= MEMORY_MAX_COSINE_DISTANCE)
    .map(({ memory }) => memory);
  return [...new Map([...rules, ...close].map((memory) => [memory.key, memory])).values()].slice(
    0,
    limit,
  );
}

/** The `limit` best-scored items; equal scores keep their order (callers pass newest first). */
export function topByScore<T>(items: readonly T[], score: (item: T) => number, limit: number): T[] {
  return items
    .map((item) => ({ item, score: score(item) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item }) => item);
}
