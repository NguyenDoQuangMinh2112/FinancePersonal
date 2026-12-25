import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { AiMemory, Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  MAX_MEMORIES_PER_USER,
  type MemoryDto,
  type MemorySource,
  type SaveMemoryInput,
} from '@finmate/contracts';
import { ActivityService } from '../../../common/activity.service';
import { conflict, notFound } from '../../../common/api-error';
import { keywordScore, topByScore } from '../../../domain/assistant/memory-recall';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { EmbeddingsService } from '../embeddings/embeddings.service';

/** Memories embedded per provider call, next to the message itself. */
const EMBED_BATCH = 99;

/** Memories added to one prompt, at most. */
export const MAX_RECALLED_MEMORIES = 8;

export type RecalledMemory = Pick<AiMemory, 'key' | 'value' | 'category'>;

function toMemoryDto(memory: Omit<AiMemory, 'embeddingModel'>): MemoryDto {
  return {
    id: memory.id,
    key: memory.key,
    value: memory.value,
    category: memory.category,
    source: memory.source,
    consentAt: memory.consentAt.toISOString(),
    createdAt: memory.createdAt.toISOString(),
    updatedAt: memory.updatedAt.toISOString(),
  };
}

const memoryText = (memory: RecalledMemory) => `${memory.key}: ${memory.value}`;

/**
 * What the user agreed Milo may remember. Rows are only written by `save`, reached from the
 * user's own form or an approved proposal; nothing is ever inferred from chat.
 */
@Injectable()
export class MemoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly embeddings: EmbeddingsService,
  ) {}

  async list(userId: string): Promise<MemoryDto[]> {
    const memories = await this.prisma.aiMemory.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
    return memories.map(toMemoryDto);
  }

  async has(userId: string, key: string): Promise<boolean> {
    return (await this.prisma.aiMemory.count({ where: { userId, key } })) > 0;
  }

  /** Creates the memory, or replaces the one with the same key; both are a fresh consent. */
  async save(
    userId: string,
    input: SaveMemoryInput,
    source: MemorySource,
    tx?: Prisma.TransactionClient,
  ): Promise<MemoryDto> {
    const execute = async (db: Prisma.TransactionClient): Promise<MemoryDto> => {
      const others = await db.aiMemory.count({ where: { userId, key: { not: input.key } } });
      if (others >= MAX_MEMORIES_PER_USER) {
        throw conflict(
          API_ERROR_CODES.MEMORY_LIMIT_REACHED,
          `At most ${MAX_MEMORIES_PER_USER} memories can be saved.`,
        );
      }
      const data = {
        value: input.value,
        category: input.category,
        source,
        consentAt: new Date(),
        // Embedded on the first recall that needs it, so saving never waits for a provider.
        embeddingModel: null,
      };
      const memory = await db.aiMemory.upsert({
        where: { userId_key: { userId, key: input.key } },
        create: { id: randomUUID(), userId, key: input.key, ...data },
        update: data,
      });
      // No key or value: the activity log outlives a memory the user deletes.
      await this.activity.log(db, {
        userId,
        action: 'ai_memory.saved',
        entityType: 'ai_memory',
        entityId: memory.id,
        summary: 'Lưu một mục ghi nhớ cho Milo',
      });
      return toMemoryDto(memory);
    };

    if (tx) return execute(tx);
    return this.prisma.$transaction(execute);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.aiMemory.deleteMany({ where: { id, userId } });
      if (count === 0) throw notFound('Memory not found.');
      await this.activity.log(tx, {
        userId,
        action: 'ai_memory.deleted',
        entityType: 'ai_memory',
        entityId: id,
        summary: 'Xoá một mục ghi nhớ của Milo',
      });
    });
  }

  /**
   * The memories to add to a prompt: all of them while they fit, else the closest in meaning,
   * else (no embeddings available) those sharing the most words, newest first.
   */
  async recall(userId: string, message: string): Promise<RecalledMemory[]> {
    const memories = await this.prisma.aiMemory.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: MAX_MEMORIES_PER_USER,
      select: { id: true, key: true, value: true, category: true, embeddingModel: true },
    });
    if (memories.length <= MAX_RECALLED_MEMORIES) return memories;
    return (
      (await this.closest(userId, message, memories)) ??
      topByScore(
        memories,
        (memory) => keywordScore(message, memoryText(memory)),
        MAX_RECALLED_MEMORIES,
      )
    );
  }

  /** The closest memories in meaning, or null when the provider gives no embeddings. */
  private async closest(
    userId: string,
    message: string,
    memories: Array<RecalledMemory & Pick<AiMemory, 'id' | 'embeddingModel'>>,
  ): Promise<RecalledMemory[] | null> {
    const model = this.embeddings.model;
    // Any left over is embedded by the next recalls.
    const missing = memories
      .filter((memory) => memory.embeddingModel !== model)
      .slice(0, EMBED_BATCH);
    const vectors = await this.embeddings.embed([message, ...missing.map(memoryText)]);
    const [query, ...fresh] = vectors ?? [];
    if (!query) return null;
    await Promise.all(
      // Raw SQL: Prisma cannot write a vector, and would bump `updated_at`, which orders memories
      // by the user's own edits. The text is matched too: an edit saved meanwhile must not get
      // the old text's vector.
      missing.map(
        ({ id, key, value }, index) => this.prisma.$executeRaw`
          UPDATE ai_memories
          SET embedding = ${JSON.stringify(fresh[index])}::vector, embedding_model = ${model}
          WHERE id = ${id}::uuid AND user_id = ${userId}::uuid AND key = ${key} AND value = ${value}`,
      ),
    );
    return this.prisma.$queryRaw<RecalledMemory[]>`
      SELECT key, value, category::text AS category
      FROM ai_memories
      WHERE user_id = ${userId}::uuid AND embedding_model = ${model}
      ORDER BY embedding <=> ${JSON.stringify(query)}::vector
      LIMIT ${MAX_RECALLED_MEMORIES}`;
  }
}
