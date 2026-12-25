import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { AiMemory, Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  MAX_MEMORIES_PER_USER,
  type DefaultAccountRule,
  type MemoryDto,
  type MemorySource,
  type SaveMemoryInput,
} from '@finmate/contracts';
import { ActivityService } from '../../../common/activity.service';
import { ApiError, conflict, notFound, validationError } from '../../../common/api-error';
import { parseDefaultAccountRule } from '../../../domain/assistant/default-account-rule';
import {
  keywordScore,
  pickRelevantMemories,
  topByScore,
} from '../../../domain/assistant/memory-recall';
import {
  hasSensitiveData,
  SENSITIVE_MEMORY_MESSAGE,
} from '../../../domain/assistant/memory-safety';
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
    expiresAt: memory.expiresAt?.toISOString() ?? null,
    defaultAccountRule: memory.category === 'RULE' ? parseDefaultAccountRule(memory) : null,
    createdAt: memory.createdAt.toISOString(),
    updatedAt: memory.updatedAt.toISOString(),
  };
}

const memoryText = (memory: RecalledMemory) => `${memory.key}: ${memory.value}`;

/** Expired rows count as gone at once; the notification job's clean-up deletes them later. */
const activeOnly = (userId: string) => ({
  userId,
  OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
});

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
      where: activeOnly(userId),
      orderBy: { updatedAt: 'desc' },
    });
    return memories.map(toMemoryDto);
  }

  async has(userId: string, key: string): Promise<boolean> {
    return (await this.prisma.aiMemory.count({ where: { ...activeOnly(userId), key } })) > 0;
  }

  /** The user's `RULE` memories that name a default account, newest first. */
  async defaultAccountRules(userId: string): Promise<DefaultAccountRule[]> {
    const rules = await this.prisma.aiMemory.findMany({
      where: { ...activeOnly(userId), category: 'RULE' },
      orderBy: { updatedAt: 'desc' },
      select: { key: true, value: true },
    });
    return rules.flatMap((rule) => parseDefaultAccountRule(rule) ?? []);
  }

  /** Creates the memory, or replaces the one with the same key; both are a fresh consent. */
  async save(
    userId: string,
    input: SaveMemoryInput,
    source: MemorySource,
    tx?: Prisma.TransactionClient,
  ): Promise<MemoryDto> {
    if (hasSensitiveData(`${input.key} ${input.value}`)) {
      throw new ApiError(400, API_ERROR_CODES.MEMORY_SENSITIVE_DATA, SENSITIVE_MEMORY_MESSAGE);
    }
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && expiresAt.getTime() <= Date.now()) {
      throw validationError('expiresAt', 'Expected a time in the future.');
    }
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
        expiresAt,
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
   * The memories to add to a prompt: all of them while they fit, else those close enough in
   * meaning (maybe none), else (no embeddings available) those sharing the most words, newest
   * first.
   */
  async recall(userId: string, message: string): Promise<RecalledMemory[]> {
    const memories = await this.prisma.aiMemory.findMany({
      where: activeOnly(userId),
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
    const nearest = await this.prisma.$queryRaw<Array<RecalledMemory & { distance: number }>>`
      SELECT key, value, category::text AS category,
             embedding <=> ${JSON.stringify(query)}::vector AS distance
      FROM ai_memories
      WHERE user_id = ${userId}::uuid AND embedding_model = ${model}
        AND (expires_at IS NULL OR expires_at > now())
      ORDER BY distance
      LIMIT ${MAX_RECALLED_MEMORIES}`;
    return pickRelevantMemories(
      nearest.map(({ distance, ...memory }) => ({ memory, distance })),
      memories.map(({ key, value, category }) => ({ key, value, category })),
      (memory) => keywordScore(message, memoryText(memory)),
      MAX_RECALLED_MEMORIES,
    );
  }
}
