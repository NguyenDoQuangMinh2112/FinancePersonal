import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiConversation, Prisma } from '@prisma/client';
import { birthdayInYear, type SseEvent } from '@finmate/contracts';
import { formatDateOnly, todayInTimeZone } from '../../common/date';
import type { AppEnv } from '../../config/env';
import { HISTORY_MAX_MESSAGES } from '../../domain/assistant/conversation-history';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { TransactionsService } from '../transactions/transactions.service';
import { runAgentLoop } from './agent-loop';
import {
  newTurnSpans,
  type AnswerVerification,
  type AssistantOutcome,
  type AssistantUsage,
  type TurnSpans,
} from './assistant-types';
import { ConversationTitleService } from './conversation-title.service';
import { LlmGatewayService } from './llm/llm-gateway.service';
import type { LlmRouting } from './llm/types';
import { MemoryService } from './memory/memory.service';
import { ProposalService, type ProposalDto } from './proposal.service';
import { RulesAssistantService } from './rules-assistant.service';
import { turnErrorLog } from './tool-error-log';
import { ToolRegistryService } from './tool-registry.service';
import type { ToolContext } from './tools/types';

/**
 * Postgres text/jsonb reject U+0000, which LLM replies occasionally contain: one stray
 * NUL would otherwise fail the whole turn's insert. Only walks plain objects/arrays.
 */
export function stripNul<T>(value: T): T {
  if (typeof value === 'string') return value.replaceAll('\u0000', '') as T;
  if (Array.isArray(value)) return value.map((item: unknown) => stripNul(item)) as T;
  if (value != null && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, stripNul(item)]),
    ) as T;
  }
  return value;
}

export const TURN_ERROR_MESSAGE = 'Milo gặp lỗi khi xử lý tin nhắn này. Bạn thử gửi lại sau nhé!';

const DAY_MS = 24 * 60 * 60_000;
const BIRTHDAY_GREETING = /mừng sinh nhật|chúc[^.!?\n]*sinh nhật|sinh nhật (?:thật )?vui vẻ/i;

/** Domain names saved with an assistant message; anything unexpected in the JSON is ignored. */
function domainsOf(metadata: Prisma.JsonValue | undefined): string[] {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return [];
  const { domains } = metadata;
  return Array.isArray(domains) ? domains.filter((name) => typeof name === 'string') : [];
}

function roundSpans(spans: TurnSpans): TurnSpans {
  return Object.fromEntries(
    Object.entries(spans).map(([key, value]) => [
      key,
      typeof value === 'number' ? Math.round(value) : value,
    ]),
  ) as unknown as TurnSpans;
}

/**
 * Per-message flow: conversation guard -> save the user's message -> recent history + memories
 * -> tool-calling agent loop (LLM_FALLBACK_ORDER) -> zero-cost rules fallback -> persist the
 * answer (+ a PENDING proposal when an L2 tool produced a draft) -> yield the SSE events the
 * controller writes out. The turn has one deadline (AI_TURN_TIMEOUT_MS) and stops when the
 * client leaves; an answer nobody waits for is dropped, its proposals included.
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
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  async *handleMessage(
    userId: string,
    conversationId: string | undefined,
    message: string,
    requestId: string,
    clientSignal?: AbortSignal,
  ): AsyncGenerator<SseEvent> {
    const conversation = conversationId
      ? await this.prisma.aiConversation.findFirst({ where: { id: conversationId, userId } })
      : null;
    if (conversationId && !conversation) {
      yield { event: 'error', data: { message: 'Không tìm thấy cuộc trò chuyện này.' } };
      yield { event: 'done', data: { conversationId } };
      return;
    }

    // Saved first, in one write with a new conversation: a turn that fails or is cut off loses
    // nothing the user typed and leaves no empty conversation behind.
    const userMessage = { id: randomUUID(), role: 'user', content: stripNul(message) };
    const conv = conversation
      ? await this.prisma.aiConversation.update({
          where: { id: conversation.id },
          data: { updatedAt: new Date(), messages: { create: userMessage } },
        })
      : await this.prisma.aiConversation.create({
          data: { id: randomUUID(), userId, messages: { create: userMessage } },
        });

    try {
      yield* this.runTurn(userId, conv, userMessage.id, message, requestId, clientSignal);
    } catch (error) {
      this.logger.error(JSON.stringify(turnErrorLog(error, requestId)));
      yield { event: 'error', data: { message: TURN_ERROR_MESSAGE } };
      yield { event: 'done', data: { conversationId: conv.id } };
    }
  }

  /** The conversation's latest messages, oldest first, without the one being answered. */
  private async recentMessages(userId: string, conversationId: string, currentId: string) {
    const rows = await this.prisma.aiMessage.findMany({
      where: {
        conversationId,
        conversation: { userId },
        role: { in: ['user', 'assistant'] },
        id: { not: currentId },
      },
      // Older turns saved both rows in the same millisecond: the answer is the newer one.
      orderBy: [{ createdAt: 'desc' }, { role: 'asc' }],
      take: HISTORY_MAX_MESSAGES,
      select: { role: true, content: true, metadata: true },
    });
    return rows.reverse();
  }

  /** Only asked on the birthday itself: did Milo already wish the user well in this conversation? */
  private async birthdayGreeted(userId: string, conversationId: string, now: Date) {
    const answers = await this.prisma.aiMessage.findMany({
      where: {
        conversationId,
        conversation: { userId },
        role: 'assistant',
        createdAt: { gte: new Date(now.getTime() - DAY_MS) },
      },
      select: { content: true },
    });
    return answers.some(({ content }) => BIRTHDAY_GREETING.test(content.normalize('NFC')));
  }

  private async *runTurn(
    userId: string,
    conv: AiConversation,
    userMessageId: string,
    message: string,
    requestId: string,
    clientSignal: AbortSignal | undefined,
  ): AsyncGenerator<SseEvent> {
    const startedAt = performance.now();
    const deadline = AbortSignal.timeout(this.config.get('AI_TURN_TIMEOUT_MS', { infer: true }));
    const signal = clientSignal ? AbortSignal.any([clientSignal, deadline]) : deadline;
    const spans = newTurnSpans();
    const timed = async <T>(span: 'historyMs' | 'memoryMs', work: Promise<T>): Promise<T> => {
      const from = performance.now();
      const result = await work;
      spans[span] = performance.now() - from;
      return result;
    };

    yield { event: 'status', data: { message: 'Milo đang đọc tin nhắn của bạn...' } };

    const now = new Date();
    const [timezone, profile, memories, { data: categories }, history] = await Promise.all([
      this.transactions.requireUserTimezone(userId),
      this.prisma.user.findUnique({ where: { id: userId }, select: { birthDate: true } }),
      timed('memoryMs', this.memories.recall(userId, message)),
      this.categories.list(userId, { includeArchived: false }),
      timed('historyMs', this.recentMessages(userId, conv.id, userMessageId)),
    ]);
    const todayLocal = todayInTimeZone(timezone, now);
    const ctx: ToolContext = { userId, timezone, todayLocal, now, requestId };
    const birthDate = formatDateOnly(profile?.birthDate);
    const isBirthday =
      birthDate !== null &&
      birthdayInYear(birthDate, Number(todayLocal.slice(0, 4))) === todayLocal;
    const birthdayGreeted = isBirthday && (await this.birthdayGreeted(userId, conv.id, now));
    const previousDomains = domainsOf(
      history.filter(({ role }) => role === 'assistant').at(-1)?.metadata,
    );

    let outcome: AssistantOutcome | null = null;
    // What the LLM used before the turn fell back to rules (the rules outcome has neither).
    let fallbackUsage: AssistantUsage | undefined;
    let fallbackRouting: LlmRouting | undefined;
    let fallbackVerification: AnswerVerification | undefined;
    let fallbackDomains: AssistantOutcome['domains'];

    for await (const event of runAgentLoop(
      {
        message,
        ctx,
        categoryNames: categories.map((category) => category.name),
        requestId,
        birthDate,
        birthdayGreeted,
        memories,
        history: history.map(({ role, content }) => ({
          role: role === 'user' ? 'user' : 'assistant',
          content,
        })),
        previousDomains,
        signal,
        spans,
      },
      { gateway: this.gateway, registry: this.registry },
    )) {
      if (event.type === 'status') {
        yield { event: 'status', data: { message: event.message } };
        continue;
      }
      if (deadline.aborted) spans.abortedBy = 'turn_timeout';
      if (event.type === 'answer') {
        outcome = event.outcome;
      } else {
        // Every LLM provider failed (or was forced to rules), or its answer failed the check:
        // zero-cost deterministic fallback that still executes the same L0 tools.
        fallbackUsage = event.usage;
        fallbackRouting = event.routing;
        fallbackVerification = event.verification;
        fallbackDomains = event.domains;
        if (clientSignal?.aborted) break;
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
    if (clientSignal?.aborted) spans.abortedBy = 'client';
    spans.totalMs = performance.now() - startedAt;
    const roundedSpans = roundSpans(spans);

    // One PII-free line per turn; the per-call gateway lines share its requestId.
    const logTurn = () =>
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
          spans: roundedSpans,
          latencyMs: Math.round(performance.now() - startedAt),
        }),
      );
    if (spans.abortedBy === 'client') {
      logTurn();
      return;
    }

    const drafts = finalOutcome.proposals ?? (finalOutcome.proposal ? [finalOutcome.proposal] : []);
    const { proposalDtos } = await this.prisma.$transaction(async (tx) => {
      const createdProposals: ProposalDto[] = [];
      for (const [index, draft] of drafts.entries()) {
        createdProposals.push(
          await this.proposals.create(tx, {
            ...draft,
            userId,
            conversationId: conv.id,
            idempotencyKey: `${requestId}:${index}`,
          }),
        );
      }

      const metadata: Record<string, unknown> = {
        provider: finalOutcome.provider,
        model: finalOutcome.model,
        toolsUsed: finalOutcome.toolsUsed,
        iterations: finalOutcome.iterations,
        // Routed domain names only (never the raw message or amounts); a follow-up inherits them.
        domains: finalOutcome.domains ?? fallbackDomains ?? ['general'],
        // Ties this message to its LLM/turn log lines.
        requestId,
        llmCalls: usage?.llmCalls ?? 0,
        ...trace,
        spans: roundedSpans,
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

    logTurn();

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
