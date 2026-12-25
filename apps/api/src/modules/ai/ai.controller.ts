import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  approveProposalSchema,
  saveMemorySchema,
  sendChatMessageSchema,
  UiPayloadSchema,
  type ConversationDetailDto,
  type ActionType,
  type ConversationSummaryDto,
  type MemoryDto,
  type MemoryListResponse,
  type UiPayload,
} from '@finmate/contracts';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../../config/env';
import { notFound } from '../../common/api-error';
import { requestIdFor } from '../../common/error.filter';
import { parseInput, parseUuid } from '../../common/zod';
import type { Prisma } from '@prisma/client';
import { titleFromFirstMessage } from '../../domain/assistant/conversation-title';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { RateLimitService } from '../auth/rate-limit.service';
import { AI_RATE_LIMIT_MESSAGE, aiRateLimitRules } from '../auth/ai-rate-limit';
import { AiOrchestratorService, TURN_ERROR_MESSAGE } from './ai-orchestrator.service';
import { MemoryService } from './memory/memory.service';
import { ProposalService, type ApproveProposalResult } from './proposal.service';
import { turnErrorLog } from './tool-error-log';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function writeSseEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function proposalIdFromMetadata(metadata: Prisma.JsonValue | null): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>).proposalId;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Every proposal of a multi-item turn (`propose_transactions`), else the single one. */
function proposalIdsFromMetadata(metadata: Prisma.JsonValue | null): string[] {
  const single = proposalIdFromMetadata(metadata);
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return [];
  const value = (metadata as Record<string, unknown>).proposalIds;
  return Array.isArray(value) && value.every((id) => typeof id === 'string')
    ? (value as string[])
    : single
      ? [single]
      : [];
}

function hasRenderableUiPayload(payload: UiPayload): boolean {
  return payload.summary_card !== undefined || payload.chart_data !== undefined;
}

/**
 * Reads persisted `uiPayloads` with safeParse so legacy rows (null column or a
 * single payload stored on `metadata.uiPayload`) and malformed JSON never make
 * conversation history fail.
 */
function uiPayloadsFromMessage(
  stored: Prisma.JsonValue | null,
  metadata: Prisma.JsonValue | null,
): UiPayload[] {
  const parsedArray = UiPayloadSchema.array().safeParse(stored);
  if (parsedArray.success) return parsedArray.data.filter(hasRenderableUiPayload);

  const parsedSingle = UiPayloadSchema.safeParse(stored);
  if (parsedSingle.success && hasRenderableUiPayload(parsedSingle.data)) {
    return [parsedSingle.data];
  }

  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    const parsedLegacy = UiPayloadSchema.safeParse((metadata as Record<string, unknown>).uiPayload);
    if (parsedLegacy.success && hasRenderableUiPayload(parsedLegacy.data)) {
      return [parsedLegacy.data];
    }
  }
  return [];
}

@Controller('ai')
export class AiController {
  private readonly logger = new Logger(AiController.name);

  constructor(
    private readonly orchestrator: AiOrchestratorService,
    private readonly proposals: ProposalService,
    private readonly memories: MemoryService,
    private readonly prisma: PrismaService,
    private readonly rateLimits: RateLimitService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  @Post('chat/stream')
  @HttpCode(HttpStatus.OK)
  async chatStream(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    this.rateLimits.consumeRules(user.userId, [
      ...aiRateLimitRules(this.config),
      { bucket: 'ai:chat:minute', limit: 20, windowMs: MINUTE_MS, message: AI_RATE_LIMIT_MESSAGE },
      { bucket: 'ai:chat:day', limit: 200, windowMs: DAY_MS, message: AI_RATE_LIMIT_MESSAGE },
    ]);
    const parsed = parseInput(sendChatMessageSchema, body);
    const requestId = requestIdFor(req);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    // The response's 'close', not the request's: Node closes the request once its body is read,
    // which would stop every turn at the start.
    const client = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) client.abort();
    });

    try {
      for await (const event of this.orchestrator.handleMessage(
        user.userId,
        parsed.conversationId,
        parsed.message,
        requestId,
        client.signal,
      )) {
        if (!client.signal.aborted) writeSseEvent(res, event.event, event.data);
      }
    } catch (error) {
      // Only a turn that failed before its message was saved gets here. Headers are already sent,
      // so ApiExceptionFilter can't handle it.
      this.logger.error(JSON.stringify(turnErrorLog(error, requestId)));
      if (!client.signal.aborted) {
        writeSseEvent(res, 'error', { message: TURN_ERROR_MESSAGE });
        if (parsed.conversationId) {
          writeSseEvent(res, 'done', { conversationId: parsed.conversationId });
        }
      }
    } finally {
      res.end();
    }
  }

  @Get('conversations')
  async listConversations(@CurrentUser() user: AuthUser): Promise<ConversationSummaryDto[]> {
    const conversations = await this.prisma.aiConversation.findMany({
      where: { userId: user.userId },
      orderBy: { updatedAt: 'desc' },
    });
    const untitled = conversations.filter((conversation) => !conversation.title);
    const firstMessages = await this.prisma.aiMessage.findMany({
      where: { conversationId: { in: untitled.map(({ id }) => id) }, role: 'user' },
      orderBy: { createdAt: 'asc' },
      distinct: ['conversationId'],
      select: { conversationId: true, content: true },
    });
    const contentById = new Map(firstMessages.map((row) => [row.conversationId, row.content]));
    return conversations.map((conversation) => ({
      id: conversation.id,
      title: conversation.title ?? titleFromFirstMessage(contentById.get(conversation.id)),
      updatedAt: conversation.updatedAt.toISOString(),
    }));
  }

  @Delete('conversations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteConversation(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    const conversationId = parseUuid(id);
    const existing = await this.prisma.aiConversation.findFirst({
      where: { id: conversationId, userId: user.userId },
    });
    if (!existing) throw notFound('Conversation not found.');
    await this.prisma.aiConversation.delete({ where: { id: conversationId } });
  }

  @Get('conversations/:id')
  async getConversation(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<ConversationDetailDto> {
    const conversationId = parseUuid(id);
    const conversation = await this.prisma.aiConversation.findFirst({
      where: { id: conversationId, userId: user.userId },
      include: {
        // A turn's user + assistant rows can share a millisecond; 'user' > 'assistant' keeps the question first.
        messages: { orderBy: [{ createdAt: 'asc' }, { role: 'desc' }] },
        proposals: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!conversation) {
      throw notFound('Conversation not found.');
    }

    const now = Date.now();
    return {
      id: conversation.id,
      title:
        conversation.title ??
        titleFromFirstMessage(
          conversation.messages.find((message) => message.role === 'user')?.content,
        ),
      messages: conversation.messages.map((message) => ({
        id: message.id,
        role: message.role as 'user' | 'assistant',
        content: message.content,
        miloMood:
          (message.miloMood as ConversationDetailDto['messages'][number]['miloMood']) ?? null,
        proposalId: proposalIdFromMetadata(message.metadata),
        proposalIds: proposalIdsFromMetadata(message.metadata),
        uiPayloads: uiPayloadsFromMessage(message.uiPayloads, message.metadata),
        createdAt: message.createdAt.toISOString(),
      })),
      proposals: conversation.proposals.map((proposal) => ({
        proposalId: proposal.id,
        actionType: proposal.actionType as ActionType,
        summaryVi: proposal.summaryVi,
        payload: proposal.payload as Record<string, unknown>,
        expiresAt: proposal.expiresAt.toISOString(),
        // The row only flips to EXPIRED on a late approve; history shows the effective state.
        status:
          proposal.status === 'PENDING' && proposal.expiresAt.getTime() <= now
            ? 'EXPIRED'
            : proposal.status,
      })),
    };
  }

  @Post('proposals/:id/approve')
  async approve(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ApproveProposalResult> {
    const parsed = parseInput(approveProposalSchema, body ?? {});
    return this.proposals.approve(user.userId, parseUuid(id), parsed.payload);
  }

  @Post('proposals/:id/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.proposals.reject(user.userId, parseUuid(id));
  }

  @Get('memories')
  async listMemories(@CurrentUser() user: AuthUser): Promise<MemoryListResponse> {
    this.limitMemoryRequests(user);
    return { data: await this.memories.list(user.userId) };
  }

  /** Submitting the form is the user's consent; an existing `key` is replaced. */
  @Put('memories')
  async saveMemory(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<MemoryDto> {
    this.limitMemoryRequests(user);
    return this.memories.save(user.userId, parseInput(saveMemorySchema, body), 'USER_EXPLICIT');
  }

  @Delete('memories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteMemory(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    this.limitMemoryRequests(user);
    await this.memories.remove(user.userId, parseUuid(id));
  }

  private limitMemoryRequests(user: AuthUser): void {
    this.rateLimits.consumeRules(user.userId, [
      { bucket: 'ai:memories:minute', limit: 60, windowMs: MINUTE_MS },
    ]);
  }
}
