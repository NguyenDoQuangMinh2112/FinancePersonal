import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  createTransactionSchema,
  type ActionProposalDto,
  type CreateTransactionInput,
  type TransactionDetailDto,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable } from '../../common/api-error';
import { parseInput } from '../../common/zod';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { TransactionsService } from '../transactions/transactions.service';

const PROPOSAL_TTL_MS = 15 * 60 * 1000;

type ProposalClient = Pick<Prisma.TransactionClient, 'aiActionProposal'>;

export interface CreateProposalInput {
  userId: string;
  conversationId: string;
  actionType: 'create_transaction';
  summaryVi: string;
  payload: CreateTransactionInput;
}

export type ProposalDto = ActionProposalDto;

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
  ) {}

  private hashPayload(payload: CreateTransactionInput): string {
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
    payloadEdits?: Partial<CreateTransactionInput>,
  ): Promise<{ transaction: TransactionDetailDto }> {
    const proposal = await this.prisma.aiActionProposal.findFirst({ where: { id, userId } });
    if (!proposal) throw notFound('AI proposal not found.');
    if (proposal.actionType !== 'create_transaction') {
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
    // POST /transactions endpoint uses, so an edited amount/date/account/category
    // gets exactly the same checks (ownership included, inside transactions.create).
    const storedPayload = proposal.payload as unknown as CreateTransactionInput;
    const payload = parseInput(createTransactionSchema, { ...storedPayload, ...payloadEdits });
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
      const transaction = (await this.transactions.create(
        userId,
        payload,
        false,
      )) as TransactionDetailDto;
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
      return { transaction };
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
