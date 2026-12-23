import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  createEventProposalPayloadSchema,
  createTransactionSchema,
  type ActionProposalDto,
  type CreateEventProposalPayload,
  type CreateTransactionInput,
  type EventDetailDto,
  type TransactionDetailDto,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { zonedToUtc } from '../../common/date';
import { conflict, notFound, unprocessable } from '../../common/api-error';
import { parseInput } from '../../common/zod';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EventsService } from '../events/events.service';
import { TransactionsService } from '../transactions/transactions.service';

const PROPOSAL_TTL_MS = 15 * 60 * 1000;

type ProposalClient = Pick<Prisma.TransactionClient, 'aiActionProposal'>;

export type CreateProposalInput =
  | {
      userId: string;
      conversationId: string;
      actionType: 'create_transaction';
      summaryVi: string;
      payload: CreateTransactionInput;
    }
  | {
      userId: string;
      conversationId: string;
      actionType: 'create_event';
      summaryVi: string;
      payload: CreateEventProposalPayload;
    };

export type ProposalDto = ActionProposalDto;

export type ApproveProposalResult =
  | { transaction: TransactionDetailDto }
  | { event: EventDetailDto };

/**
 * L2-approval proposals (docs: finmate_ai_agent_architecture_v2_0.md §6.1).
 * The user may edit fields on the proposal card before approving; the merged
 * payload is always fully re-validated (never trusted as submitted) and its
 * hash recomputed, so the stored record always reflects exactly what ran.
 */
@Injectable()
export class ProposalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly transactions: TransactionsService,
    private readonly events: EventsService,
  ) {}

  private hashPayload(payload: unknown): string {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  /** Creates a PENDING proposal, usually inside the orchestrator's own transaction. */
  async create(db: ProposalClient, input: CreateProposalInput): Promise<ProposalDto> {
    const id = randomUUID();
    const payloadHash = this.hashPayload(input.payload);
    const expiresAt = new Date(Date.now() + PROPOSAL_TTL_MS);

    await db.aiActionProposal.create({
      data: {
        id,
        userId: input.userId,
        conversationId: input.conversationId,
        actionType: input.actionType,
        summaryVi: input.summaryVi,
        payload: input.payload as Prisma.InputJsonValue,
        payloadHash,
        // Explicit, not just the schema default: Milo never creates a pre-approved write.
        status: 'PENDING',
        idempotencyKey: randomUUID(),
        expiresAt,
      },
    });

    return {
      proposalId: id,
      actionType: input.actionType,
      summaryVi: input.summaryVi,
      payload: input.payload,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async approve(
    userId: string,
    id: string,
    payloadEdits?: Record<string, unknown>,
  ): Promise<ApproveProposalResult> {
    const proposal = await this.prisma.aiActionProposal.findFirst({ where: { id, userId } });
    if (!proposal) throw notFound('AI proposal not found.');
    if (proposal.actionType !== 'create_transaction' && proposal.actionType !== 'create_event') {
      throw unprocessable(API_ERROR_CODES.VALIDATION_ERROR, 'Unsupported proposal action type.');
    }
    if (proposal.status !== 'PENDING') {
      throw conflict(
        API_ERROR_CODES.PROPOSAL_REJECTED,
        `This proposal was already ${proposal.status.toLowerCase()}.`,
      );
    }
    if (proposal.expiresAt.getTime() < Date.now()) {
      await this.prisma.aiActionProposal.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'EXPIRED' },
      });
      throw unprocessable(API_ERROR_CODES.PROPOSAL_EXPIRED, 'This proposal has expired.');
    }

    // Edits from the proposal card are never trusted as-is: merge over the stored
    // payload and re-validate the whole thing with the same schema the normal
    // POST /transactions or POST /events endpoint uses, so an edited amount/date/
    // account/category or event title/date gets exactly the same checks (ownership
    // included, inside transactions.create / events.create).
    const storedPayload = proposal.payload as unknown as Record<string, unknown>;
    const merged = { ...storedPayload, ...(payloadEdits ?? {}) };
    const payload =
      proposal.actionType === 'create_event'
        ? parseInput(createEventProposalPayloadSchema, merged)
        : parseInput(createTransactionSchema, merged);
    const payloadHash = this.hashPayload(payload);
    const wasEdited = payloadHash !== proposal.payloadHash;

    // The real duplicate-transaction guard: a single UPDATE ... WHERE status = 'PENDING'
    // is atomic in Postgres, so under a double-click or any concurrent approve() race,
    // only one call can flip PENDING -> APPROVED; every other racer gets count 0 below
    // and never reaches transactions.create(). The status checks above are only a
    // faster, friendlier error for the already-resolved case — this line is what
    // actually prevents a duplicate ledger transaction. The payload/payloadHash are
    // overwritten here too, so the stored proposal always reflects what was executed.
    const claimed = await this.prisma.aiActionProposal.updateMany({
      where: { id, userId, status: 'PENDING' },
      data: { status: 'APPROVED', payload: payload as Prisma.InputJsonValue, payloadHash },
    });
    if (claimed.count === 0) {
      throw conflict(API_ERROR_CODES.PROPOSAL_REJECTED, 'This proposal was already resolved.');
    }

    try {
      const executed: ApproveProposalResult =
        proposal.actionType === 'create_event'
          ? {
              event: await this.events.create(
                userId,
                eventInputFrom(
                  payload as CreateEventProposalPayload,
                  await this.transactions.requireUserTimezone(userId),
                ),
              ),
            }
          : {
              transaction: (await this.transactions.create(
                userId,
                payload as CreateTransactionInput,
                false,
              )) as TransactionDetailDto,
            };
      await this.prisma.$transaction(async (tx) => {
        await tx.aiActionProposal.update({ where: { id }, data: { executedAt: new Date() } });
        await this.activity.log(tx, {
          userId,
          action: 'ai_proposal.approve',
          entityType: 'ai_action_proposal',
          entityId: id,
          summary: `Milo: ${proposal.summaryVi}${wasEdited ? ' (đã chỉnh sửa trước khi lưu)' : ''}`,
        });
      });
      return executed;
    } catch (error) {
      await this.prisma.aiActionProposal.update({ where: { id }, data: { status: 'FAILED' } });
      throw error;
    }
  }

  async reject(userId: string, id: string): Promise<void> {
    const proposal = await this.prisma.aiActionProposal.findFirst({ where: { id, userId } });
    if (!proposal) throw notFound('AI proposal not found.');
    const claimed = await this.prisma.aiActionProposal.updateMany({
      where: { id, userId, status: 'PENDING' },
      data: { status: 'REJECTED' },
    });
    if (claimed.count === 0) {
      throw conflict(API_ERROR_CODES.PROPOSAL_REJECTED, 'This proposal was already resolved.');
    }
  }
}

/**
 * Maps an approved `create_event` proposal payload onto the `POST /events` input:
 * a single all-day event spanning the local day `date` (start 00:00, end next-day
 * 00:00 in the user's timezone) with the planned budget as its estimated budget.
 */
function eventInputFrom(payload: CreateEventProposalPayload, timeZone: string) {
  const start = zonedToUtc(
    {
      year: Number(payload.date.slice(0, 4)),
      month: Number(payload.date.slice(5, 7)),
      day: Number(payload.date.slice(8, 10)),
      hour: 0,
      minute: 0,
    },
    timeZone,
  );
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return {
    title: payload.title,
    category: payload.category,
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    allDay: true,
    status: 'PLANNED' as const,
    ...(payload.notes ? { notes: payload.notes } : {}),
    ...(payload.estimatedCost && payload.estimatedCost !== '0.00'
      ? { estimatedBudget: payload.estimatedCost }
      : {}),
  };
}
