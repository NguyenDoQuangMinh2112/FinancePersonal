import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { CreateTransactionInput, SseEvent } from '@finmate/contracts';
import { todayInTimeZone } from '../../common/date';
import { extractAmountAndDate } from '../../domain/assistant/vn-expense-parser';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccountsService } from '../accounts/accounts.service';
import { CategoriesService } from '../categories/categories.service';
import { TransactionsService } from '../transactions/transactions.service';
import { resolveCategoryId, resolveDefaultAccountId } from './category-account-resolver';
import { LlmGatewayService } from './llm/llm-gateway.service';
import { ProposalService } from './proposal.service';

/**
 * Per-message flow: VN pre-processor -> LlmGatewayService -> resolve real
 * category/account ids -> persist messages (+ a proposal on the finance
 * path) -> yield the SSE events the controller writes out.
 */
@Injectable()
export class AiOrchestratorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: LlmGatewayService,
    private readonly proposals: ProposalService,
    private readonly categories: CategoriesService,
    private readonly accounts: AccountsService,
    private readonly transactions: TransactionsService,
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

    const now = new Date();
    const timezone = await this.transactions.requireUserTimezone(userId);
    const todayLocal = todayInTimeZone(timezone, now);
    const preNormalized = extractAmountAndDate(message, { now });

    const [{ data: categories }, { data: accounts }] = await Promise.all([
      this.categories.list(userId, { includeArchived: false }),
      this.accounts.list(userId, { includeArchived: false }),
    ]);

    const { result, provider } = await this.gateway.interpret(
      message,
      {
        todayLocal,
        normalizedAmount: preNormalized?.amount,
        normalizedDate: preNormalized?.transactionDate,
        categoryNames: categories.map((category) => category.name),
      },
      now,
      requestId,
    );

    yield { event: 'milo_mood', data: { mood: result.miloMood } };
    yield { event: 'text_delta', data: { delta: result.replyVi } };

    let payload: CreateTransactionInput | null = null;
    let summaryVi = '';
    if (result.isTransaction && result.amount && result.transactionDate && result.type) {
      const accountId = resolveDefaultAccountId(accounts);
      const categoryId = resolveCategoryId(categories, result.type, result.categoryName);
      if (accountId && categoryId) {
        const description =
          result.description ?? (result.type === 'EXPENSE' ? 'Khoản chi' : 'Khoản thu');
        payload = {
          type: result.type,
          amount: String(result.amount),
          categoryId,
          accountId,
          transactionDate: result.transactionDate,
          description,
        };
        summaryVi = `${result.type === 'EXPENSE' ? 'Chi' : 'Thu'} ${new Intl.NumberFormat('vi-VN').format(result.amount)}đ — ${description} (${result.transactionDate})`;
      }
    }

    const proposalDto = await this.prisma.$transaction(async (tx) => {
      await tx.aiMessage.create({
        data: { id: randomUUID(), conversationId: conv.id, role: 'user', content: message },
      });
      await tx.aiMessage.create({
        data: {
          id: randomUUID(),
          conversationId: conv.id,
          role: 'assistant',
          content: result.replyVi,
          miloMood: result.miloMood,
          metadata: { provider } as Prisma.InputJsonValue,
        },
      });
      await tx.aiConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });

      if (!payload) return null;
      return this.proposals.create(tx, {
        userId,
        conversationId: conv.id,
        actionType: 'create_transaction',
        summaryVi,
        payload,
      });
    });

    if (proposalDto) {
      yield { event: 'proposal', data: proposalDto };
    }
    yield { event: 'done', data: { conversationId: conv.id } };
  }
}
