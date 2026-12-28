import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma, Transfer } from '@prisma/client';
import {
  API_ERROR_CODES,
  type TransferDto,
  type TransferListQuery,
  type CreateTransferInput,
  type UpdateTransferInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable, validationError } from '../../common/api-error';
import { dateOnlyToUtc, formatDateOnly } from '../../common/date';
import { centsToMoney, toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

type TransferWithAccounts = Prisma.TransferGetPayload<{
  include: { fromAccount: true; toAccount: true };
}>;

@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  private static toDto(transfer: TransferWithAccounts): TransferDto {
    return {
      id: transfer.id,
      amount: centsToMoney(toCents(transfer.amount)),
      currency: 'VND',
      transferDate: formatDateOnly(transfer.transferDate) ?? '',
      description: transfer.description,
      purpose: transfer.purpose,
      fromAccount: {
        id: transfer.fromAccount.id,
        name: transfer.fromAccount.name,
        type: transfer.fromAccount.type,
      },
      toAccount: {
        id: transfer.toAccount.id,
        name: transfer.toAccount.name,
        type: transfer.toAccount.type,
      },
      createdAt: transfer.createdAt.toISOString(),
      updatedAt: transfer.updatedAt.toISOString(),
    };
  }

  async list(userId: string, query: TransferListQuery) {
    const where: Prisma.TransferWhereInput = { userId, deletedAt: null };
    if (query.accountId) {
      where.OR = [{ fromAccountId: query.accountId }, { toAccountId: query.accountId }];
    }
    if (query.from || query.to) {
      where.transferDate = {
        ...(query.from ? { gte: dateOnlyToUtc(query.from) } : {}),
        ...(query.to ? { lte: dateOnlyToUtc(query.to) } : {}),
      };
    }
    const [total, rows] = await Promise.all([
      this.prisma.transfer.count({ where }),
      this.prisma.transfer.findMany({
        where,
        orderBy: [{ transferDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { fromAccount: true, toAccount: true },
      }),
    ]);
    return {
      data: rows.map((row) => TransfersService.toDto(row)),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  }

  private async requireTransfer(userId: string, id: string): Promise<TransferWithAccounts> {
    const transfer = await this.prisma.transfer.findFirst({
      where: { id, userId, deletedAt: null },
      include: { fromAccount: true, toAccount: true },
    });
    if (!transfer) throw notFound();
    return transfer;
  }

  private async validateAccounts(
    userId: string,
    fromAccountId: string,
    toAccountId: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    if (fromAccountId === toAccountId) {
      throw unprocessable(
        API_ERROR_CODES.TRANSFER_SAME_ACCOUNT,
        'Transfer accounts must be different.',
      );
    }
    const accounts = await client.account.findMany({
      where: { userId, id: { in: [fromAccountId, toAccountId] } },
    });
    const from = accounts.find((account) => account.id === fromAccountId);
    const to = accounts.find((account) => account.id === toAccountId);
    if (!from) throw validationError('fromAccountId', 'Account does not exist.');
    if (!to) throw validationError('toAccountId', 'Account does not exist.');
    if (from.isArchived || to.isArchived) {
      throw unprocessable(API_ERROR_CODES.ACCOUNT_ARCHIVED, 'The selected account is archived.');
    }
  }

  /** `outer`: a caller-owned transaction (an approved proposal) to take part in. */
  async create(
    userId: string,
    input: CreateTransferInput,
    outer?: Prisma.TransactionClient,
  ): Promise<TransferDto> {
    await this.validateAccounts(userId, input.fromAccountId, input.toAccountId, outer);
    const id = randomUUID();
    const execute = async (tx: Prisma.TransactionClient) => {
      const transfer = await tx.transfer.create({
        data: {
          id,
          userId,
          fromAccountId: input.fromAccountId,
          toAccountId: input.toAccountId,
          amount: input.amount,
          currency: 'VND',
          transferDate: dateOnlyToUtc(input.transferDate),
          description: input.description ?? null,
          purpose: 'GENERAL',
        },
        include: { fromAccount: true, toAccount: true },
      });
      await this.activity.log(tx, {
        userId,
        action: 'transfer.created',
        entityType: 'transfer',
        entityId: id,
        summary: `Transferred ${centsToMoney(toCents(transfer.amount))}`,
      });
      return transfer;
    };
    const created = outer ? await execute(outer) : await this.prisma.$transaction(execute);
    return TransfersService.toDto(created);
  }

  async update(userId: string, id: string, input: UpdateTransferInput): Promise<TransferDto> {
    const existing = await this.requireTransfer(userId, id);
    if (existing.purpose !== 'GENERAL') {
      throw conflict(
        API_ERROR_CODES.TRANSFER_LINKED_TO_SAVINGS,
        'Transfers linked to savings cannot be edited directly.',
      );
    }
    const fromAccountId = input.fromAccountId ?? existing.fromAccountId;
    const toAccountId = input.toAccountId ?? existing.toAccountId;
    if (input.fromAccountId !== undefined || input.toAccountId !== undefined) {
      await this.validateAccounts(userId, fromAccountId, toAccountId);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const transfer = await tx.transfer.update({
        where: { id, userId },
        data: {
          ...(input.amount !== undefined ? { amount: input.amount } : {}),
          ...(input.transferDate !== undefined
            ? { transferDate: dateOnlyToUtc(input.transferDate) }
            : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.fromAccountId !== undefined ? { fromAccountId } : {}),
          ...(input.toAccountId !== undefined ? { toAccountId } : {}),
        },
        include: { fromAccount: true, toAccount: true },
      });
      await this.activity.log(tx, {
        userId,
        action: 'transfer.updated',
        entityType: 'transfer',
        entityId: id,
        summary: `Updated transfer ${centsToMoney(toCents(createdAmount(transfer)))}`,
      });
      return transfer;
    });
    return TransfersService.toDto(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.requireTransfer(userId, id);
    if (existing.purpose !== 'GENERAL') {
      throw conflict(
        API_ERROR_CODES.TRANSFER_LINKED_TO_SAVINGS,
        'Transfers linked to savings cannot be deleted directly.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.transfer.update({
        where: { id, userId },
        data: { deletedAt: new Date() },
      });
      await this.activity.log(tx, {
        userId,
        action: 'transfer.deleted',
        entityType: 'transfer',
        entityId: id,
        summary: 'Deleted transfer',
      });
    });
  }
}

function createdAmount(transfer: Transfer) {
  return transfer.amount;
}
