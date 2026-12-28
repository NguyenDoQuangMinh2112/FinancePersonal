import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  createEventProposalPayloadSchema,
  createTransactionSchema,
  createTransferSchema,
  goalContributionProposalPayloadSchema,
  refundProposalPayloadSchema,
  saveMemorySchema,
  type ActionProposalDto,
  type CreateEventProposalPayload,
  type CreateTransactionInput,
  type CreateTransferInput,
  type EventDetailDto,
  type GoalContributionProposalPayload,
  type RefundProposalPayload,
  type SavingsContributionDto,
  type TransferDto,
  type MemoryDto,
  type SaveMemoryInput,
  type TransactionDetailDto,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { zonedToUtc } from '../../common/date';
import { conflict, notFound, unprocessable } from '../../common/api-error';
import { parseInput } from '../../common/zod';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EventsService } from '../events/events.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { TransactionsService } from '../transactions/transactions.service';
import { TransfersService } from '../transfers/transfers.service';
import { MemoryService } from './memory/memory.service';
import type { ToolProposalDraft } from './tools/types';

const PROPOSAL_TTL_MS = 15 * 60 * 1000;

type ProposalClient = Pick<Prisma.TransactionClient, 'aiActionProposal'>;

export type CreateProposalInput = ToolProposalDraft & {
  userId: string;
  conversationId: string;
  /** Names the action that asks for this proposal (request id + position); any text. */
  idempotencyKey?: string;
};

export type ProposalDto = ActionProposalDto;

export type ApproveProposalResult =
  | { transaction: TransactionDetailDto }
  | { event: EventDetailDto }
  | { memory: MemoryDto }
  | { transfer: TransferDto }
  | { contribution: SavingsContributionDto }
  | { refund: { id: string } };

const PAYLOAD_SCHEMAS = {
  create_transaction: createTransactionSchema,
  create_event: createEventProposalPayloadSchema,
  create_memory: saveMemorySchema,
  create_transfer: createTransferSchema,
  create_goal_contribution: goalContributionProposalPayloadSchema,
  create_refund: refundProposalPayloadSchema,
} as const;
type ProposalAction = keyof typeof PAYLOAD_SCHEMAS;

/** The same parts always give the same UUID, the type of the `idempotency_key` column. */
function uuidFrom(...parts: string[]): string {
  const hex = createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Deterministic JSON (sorted object keys, no undefined values) for hashing canonical payloads. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
    .join(',')}}`;
}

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
    private readonly memories: MemoryService,
    private readonly transfers: TransfersService,
    private readonly savingsGoals: SavingsGoalsService,
  ) {}

  private hashPayload(payload: unknown): string {
    return createHash('sha256').update(stableStringify(payload)).digest('hex');
  }

  /**
   * Validates and canonicalizes a payload with the same schema `approve` uses, so
   * semantically equal inputs (e.g. amount "45000" vs "45000.00") hash identically.
   */
  private canonicalPayload(action: ProposalAction, payload: unknown): unknown {
    return parseInput(PAYLOAD_SCHEMAS[action], payload);
  }

  /**
   * Creates a PENDING proposal, usually inside the orchestrator's own transaction. A repeat of the
   * same request (same `idempotencyKey` and payload) gets the proposal that is still waiting. Two
   * repeats at the same instant cannot both insert: the column is unique, so the second one fails.
   */
  async create(db: ProposalClient, input: CreateProposalInput): Promise<ProposalDto> {
    const id = randomUUID();
    if (!Object.hasOwn(PAYLOAD_SCHEMAS, input.actionType)) {
      throw unprocessable(API_ERROR_CODES.VALIDATION_ERROR, 'Unsupported proposal action type.');
    }
    const action = input.actionType as ProposalAction;
    const payloadHash = this.hashPayload(this.canonicalPayload(action, input.payload));
    const expiresAt = new Date(Date.now() + PROPOSAL_TTL_MS);

    // The payload is part of the key: a client that reuses one request id must still get a new
    // proposal for a new message.
    let idempotencyKey: string = randomUUID();
    if (input.idempotencyKey) {
      const key = uuidFrom(input.userId, input.idempotencyKey, action, payloadHash);
      const existing = await db.aiActionProposal.findFirst({
        where: { userId: input.userId, idempotencyKey: key },
      });
      if (existing?.status === 'PENDING' && existing.expiresAt.getTime() > Date.now()) {
        return {
          proposalId: existing.id,
          actionType: action,
          summaryVi: existing.summaryVi,
          payload: existing.payload as Record<string, unknown>,
          expiresAt: existing.expiresAt.toISOString(),
        };
      }
      // Already answered or expired: the user is asked again, under a key of its own.
      if (!existing) idempotencyKey = key;
    }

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
        idempotencyKey,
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
    if (!Object.hasOwn(PAYLOAD_SCHEMAS, proposal.actionType)) {
      throw unprocessable(API_ERROR_CODES.VALIDATION_ERROR, 'Unsupported proposal action type.');
    }
    const action = proposal.actionType as ProposalAction;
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
    const payload: unknown = parseInput(PAYLOAD_SCHEMAS[action], merged);
    const payloadHash = this.hashPayload(payload);
    const wasEdited = payloadHash !== proposal.payloadHash;

    // The real duplicate-transaction guard: a single UPDATE ... WHERE status = 'PENDING'
    // is atomic in Postgres, so under a double-click or any concurrent approve() race,
    // only one call can flip PENDING -> APPROVED; every other racer gets count 0 below
    // and never reaches the write service. The claim, the write, executedAt and the
    // activity log share one transaction: a failed write rolls everything back (no
    // orphan record, no APPROVED/executedAt, no log) and only then marks the proposal FAILED.
    let claimed = false;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const claim = await tx.aiActionProposal.updateMany({
          where: { id, userId, status: 'PENDING' },
          data: { status: 'APPROVED', payload: payload as Prisma.InputJsonValue, payloadHash },
        });
        if (claim.count === 0) {
          throw conflict(API_ERROR_CODES.PROPOSAL_REJECTED, 'This proposal was already resolved.');
        }
        claimed = true;

        const executed = await this.execute(userId, action, payload, tx);
        await tx.aiActionProposal.update({ where: { id }, data: { executedAt: new Date() } });
        await this.activity.log(tx, {
          userId,
          action: 'ai_proposal.approve',
          entityType: 'ai_action_proposal',
          entityId: id,
          // The log outlives a deleted memory, so it never repeats what was remembered.
          summary:
            action === 'create_memory'
              ? 'Milo: đồng ý lưu một mục ghi nhớ'
              : `Milo: ${proposal.summaryVi}${wasEdited ? ' (đã chỉnh sửa trước khi lưu)' : ''}`,
        });
        return executed;
      });
    } catch (error) {
      // Only a failure after a successful claim can leave the proposal needing FAILED;
      // a lost claim race must surface as its conflict without touching the winner's row.
      if (claimed) {
        await this.prisma.aiActionProposal.update({ where: { id }, data: { status: 'FAILED' } });
      }
      throw error;
    }
  }

  /** Runs the approved action through the same service its normal endpoint uses. */
  private async execute(
    userId: string,
    action: ProposalAction,
    payload: unknown,
    tx: Prisma.TransactionClient,
  ): Promise<ApproveProposalResult> {
    if (action === 'create_memory') {
      return {
        memory: await this.memories.save(
          userId,
          payload as SaveMemoryInput,
          'ASSISTANT_CONFIRMED',
          tx,
        ),
      };
    }
    if (action === 'create_event') {
      const timeZone = await this.transactions.requireUserTimezone(userId, tx);
      return {
        event: await this.events.create(
          userId,
          eventInputFrom(payload as CreateEventProposalPayload, timeZone),
          tx,
        ),
      };
    }
    if (action === 'create_transfer') {
      return {
        transfer: await this.transfers.create(userId, payload as CreateTransferInput, tx),
      };
    }
    if (action === 'create_goal_contribution') {
      const { goalId, ...input } = payload as GoalContributionProposalPayload;
      const result = await this.savingsGoals.createContribution(userId, goalId, input, tx);
      return { contribution: result.contribution };
    }
    if (action === 'create_refund') {
      const { transactionId, ...input } = payload as RefundProposalPayload;
      const result = await this.transactions.createRefund(userId, transactionId, input, tx);
      return { refund: { id: result.refund.id } };
    }
    return {
      transaction: (await this.transactions.create(
        userId,
        payload as CreateTransactionInput,
        false,
        tx,
      )) as TransactionDetailDto,
    };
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
