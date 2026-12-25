import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { SseEvent } from '@finmate/contracts';
import { formatDateOnly, todayInTimeZone } from '../../common/date';
import { routeVnIntent } from '../../domain/assistant/vn-intent-router';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { TransactionsService } from '../transactions/transactions.service';
import { runAgentLoop } from './agent-loop';
import type { AnswerVerification, AssistantOutcome, AssistantUsage } from './assistant-types';
import { ConversationTitleService } from './conversation-title.service';
import { LlmGatewayService } from './llm/llm-gateway.service';
import type { LlmRouting } from './llm/types';
import { MemoryService } from './memory/memory.service';
import { ProposalService, type ProposalDto } from './proposal.service';
import { RulesAssistantService } from './rules-assistant.service';
import { ToolRegistryService } from './tool-registry.service';
import type { ToolContext } from './tools/types';

/**
 * Postgres text/jsonb reject U+0000, which LLM replies occasionally contain: one stray
 * NUL would otherwise fail the whole turn's insert. Only walks plain objects/arrays.
 */
export function stripNul<T>(value: T): T {
  if (typeof value === 'string') return value.replaceAll('\u0000', '') as T;
  if (Array.isArray(value)) return value.map((item: unknown) => stripNul(item)) as T;
  if (value !== null && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, stripNul(item)]),
    ) as T;
  }
  return value;
}

/**
 * Per-message flow: conversation guard -> deterministic tool-calling agent
 * loop (LLM_FALLBACK_ORDER) -> zero-cost rules fallback -> persist
 * messages (+ a PENDING proposal when L2 `propose_transaction` produced a
 * draft) -> yield the SSE events the controller writes out.
 *
 * `userId` always comes from the authenticated JWT (`CurrentUser`), never from
 * the message body or model output.
 */
@Injectable()
export class AiOrchestratorService {
  private readonly logger = new Logger(AiOrchestratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: LlmGatewayService,
    private readonly proposals: ProposalService,
    private readonly categories: CategoriesService,
    private readonly transactions: TransactionsService,
    private readonly registry: ToolRegistryService,
    private readonly rules: RulesAssistantService,
    private readonly memories: MemoryService,
    private readonly titles: ConversationTitleService,
  ) {}

  async *handleMessage(
    userId: string,
    conversationId: string | undefined,
    message: string,
    requestId: string,
  ): AsyncGenerator<SseEvent> {
    const conversation = conversationId
      ? await this.prisma.aiConversation.findFirst({ where: { id: conversationId, userId } })
      : null;
    if (conversationId && !conversation) {
      yield { event: 'error', data: { message: 'Không tìm thấy cuộc trò chuyện này.' } };
      yield { event: 'done', data: { conversationId } };
      return;
    }

    const conv =
      conversation ??
      (await this.prisma.aiConversation.create({ data: { id: randomUUID(), userId } }));

    yield { event: 'status', data: { message: 'Milo đang đọc tin nhắn của bạn...' } };

    const startedAt = Date.now();
    const now = new Date();
    const [timezone, profile, memories] = await Promise.all([
      this.transactions.requireUserTimezone(userId),
      this.prisma.user.findUnique({ where: { id: userId }, select: { birthDate: true } }),
      this.memories.recall(userId, message),
    ]);
    const todayLocal = todayInTimeZone(timezone, now);
    const ctx: ToolContext = { userId, timezone, todayLocal, now, requestId };

    const { data: categories } = await this.categories.list(userId, { includeArchived: false });

    let outcome: AssistantOutcome | null = null;
    // What the LLM used before the turn fell back to rules (the rules outcome has neither).
    let fallbackUsage: AssistantUsage | undefined;
    let fallbackRouting: LlmRouting | undefined;
    let fallbackVerification: AnswerVerification | undefined;

    for await (const event of runAgentLoop(
      {
        message,
        ctx,
        categoryNames: categories.map((category) => category.name),
        requestId,
        birthDate: formatDateOnly(profile?.birthDate),
        memories,
      },
      { gateway: this.gateway, registry: this.registry },
    )) {
      if (event.type === 'status') {
        yield { event: 'status', data: { message: event.message } };
      } else if (event.type === 'answer') {
        outcome = event.outcome;
      } else {
        // Every LLM provider failed (or was forced to rules), or its answer failed the check:
        // zero-cost deterministic fallback that still executes the same L0 tools.
        fallbackUsage = event.usage;
        fallbackRouting = event.routing;
        fallbackVerification = event.verification;
        for await (const fallbackEvent of this.rules.respond({ message, ctx })) {
          if (fallbackEvent.type === 'status') {
            yield { event: 'status', data: { message: fallbackEvent.message } };
          } else if (fallbackEvent.type === 'answer') {
            outcome = fallbackEvent.outcome;
          }
        }
      }
    }

    const finalOutcome: AssistantOutcome = stripNul(
      outcome ?? {
        text: 'Milo chưa thể xử lý yêu cầu này lúc này. Bạn thử diễn đạt lại giúp Milo nhé!',
        mood: 'thinking',
        provider: 'rules',
        model: null,
        toolsUsed: [],
        iterations: 0,
      },
    );
    const uiPayloads = finalOutcome.uiPayloads ?? [];
    const usage = finalOutcome.usage ?? fallbackUsage;
    const routing = finalOutcome.routing ?? fallbackRouting;
    // Provider names and counts only: shared by the stored metadata and the log line.
    const trace = {
      fallbackChain: routing?.fallbackChain ?? [],
      skippedProviders: routing?.skippedProviders ?? [],
      fallbackReason: routing?.fallbackReason ?? null,
      promptTokens: usage?.promptTokens ?? 0,
      completionTokens: usage?.completionTokens ?? 0,
      // Cloudflare only, an estimate from its price list (not billed usage).
      estimatedNeurons: usage?.estimatedNeurons ?? null,
    };
    const verification = finalOutcome.verification ?? fallbackVerification;

    const drafts = finalOutcome.proposals ?? (finalOutcome.proposal ? [finalOutcome.proposal] : []);
    const { proposalDtos } = await this.prisma.$transaction(async (tx) => {
      await tx.aiMessage.create({
        data: {
          id: randomUUID(),
          conversationId: conv.id,
          role: 'user',
          content: stripNul(message),
        },
      });

      const createdProposals: ProposalDto[] = [];
      for (const draft of drafts) {
        createdProposals.push(
          await this.proposals.create(tx, { ...draft, userId, conversationId: conv.id }),
        );
      }

      const metadata: Record<string, unknown> = {
        provider: finalOutcome.provider,
        model: finalOutcome.model,
        toolsUsed: finalOutcome.toolsUsed,
        iterations: finalOutcome.iterations,
        // Routed domain names only (never the raw message or amounts).
        domains: routeVnIntent(message).domains,
        // Ties this message to its LLM/turn log lines.
        requestId,
        llmCalls: usage?.llmCalls ?? 0,
        ...trace,
        ...(verification ? { verification } : {}),
      };
      if (createdProposals[0]) metadata.proposalId = createdProposals[0].proposalId;
      if (createdProposals.length > 1) {
        metadata.proposalIds = createdProposals.map((proposal) => proposal.proposalId);
      }

      await tx.aiMessage.create({
        data: {
          id: randomUUID(),
          conversationId: conv.id,
          role: 'assistant',
          content: finalOutcome.text,
          miloMood: finalOutcome.mood,
          metadata: metadata as Prisma.InputJsonValue,
          uiPayloads: uiPayloads as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.aiConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });
      return { proposalDtos: createdProposals };
    });

    // One PII-free line per turn; the per-call gateway lines share its requestId.
    this.logger.log(
      JSON.stringify({
        requestId,
        event: 'milo_turn',
        provider: finalOutcome.provider,
        model: finalOutcome.model,
        iterations: finalOutcome.iterations,
        toolsUsed: finalOutcome.toolsUsed,
        llmCalls: usage?.llmCalls ?? 0,
        ...trace,
        memories: memories.length,
        verification: verification?.status ?? null,
        issues: verification?.issues ?? [],
        latencyMs: Date.now() - startedAt,
      }),
    );

    // Unawaited: the answer does not wait for the title.
    if (!conv.title) void this.titles.nameConversation(userId, conv.id, requestId);

    yield { event: 'milo_mood', data: { mood: finalOutcome.mood } };
    yield { event: 'text_delta', data: { delta: finalOutcome.text } };
    for (const uiPayload of uiPayloads) {
      yield { event: 'ui_payload', data: uiPayload };
    }
    for (const proposalDto of proposalDtos) {
      yield { event: 'proposal', data: proposalDto };
    }
    yield { event: 'done', data: { conversationId: conv.id } };
  }
}
