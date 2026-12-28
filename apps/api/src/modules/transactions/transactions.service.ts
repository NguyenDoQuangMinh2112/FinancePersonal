import { randomUUID } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  type CategoryKind,
  type CreateRefundInput,
  type CreateTransactionInput,
  type RefundCreateResponse,
  type TransactionDetailDto,
  type TransactionDryRunResponse,
  type TransactionListItemDto,
  type TransactionListQuery,
  type TransactionWarningDto,
  type UpdateTransactionInput,
} from '@finmate/contracts';
import { AccountBalanceService } from '../../common/account-balance.service';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable, validationError } from '../../common/api-error';
import { dateOnlyToUtc, formatDateOnly, isWithinOneYearFuture } from '../../common/date';
import { centsToMoney, toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationEngineService } from '../notifications/notification-engine.service';

type DbClient = Prisma.TransactionClient;

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balances: AccountBalanceService,
    private readonly activity: ActivityService,
    @Optional() private readonly notifications?: NotificationEngineService,
  ) {}

  // ---------------------------------------------------------------------------
  // Validation helpers shared with shopping/events
  // ---------------------------------------------------------------------------

  async requireActiveAccount(db: DbClient, userId: string, accountId: string, path = 'accountId') {
    const account = await db.account.findFirst({ where: { id: accountId, userId } });
    if (!account) {
      throw validationError(path, 'Account does not exist.');
    }
    if (account.isArchived) {
      throw unprocessable(API_ERROR_CODES.ACCOUNT_ARCHIVED, 'The selected account is archived.');
    }
    return account;
  }

  async requireActiveCategory(
    db: DbClient,
    userId: string,
    categoryId: string,
    expectedKind: CategoryKind,
    path = 'categoryId',
  ) {
    const category = await db.category.findFirst({ where: { id: categoryId, userId } });
    if (!category) {
      throw validationError(path, 'Category does not exist.');
    }
    if (category.kind !== expectedKind) {
      throw unprocessable(
        API_ERROR_CODES.CATEGORY_KIND_MISMATCH,
        'Category kind does not match the transaction type.',
      );
    }
    if (category.isArchived) {
      throw validationError(path, 'Category is archived.');
    }
    return category;
  }

  async requireUserTimezone(
    userId: string,
    db: DbClient | PrismaService = this.prisma,
  ): Promise<string> {
    const user = await db.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { timezone: true },
    });
    if (!user) throw notFound();
    return user.timezone;
  }

  // ---------------------------------------------------------------------------
  // Queries
  // ---------------------------------------------------------------------------

  async list(
    userId: string,
    query: TransactionListQuery,
  ): Promise<{
    data: TransactionListItemDto[];
    meta: { page: number; pageSize: number; total: number; totalPages: number };
  }> {
    const where: Prisma.TransactionWhereInput = { userId, deletedAt: null };
    if (query.from || query.to) {
      where.transactionDate = {
        ...(query.from ? { gte: dateOnlyToUtc(query.from) } : {}),
        ...(query.to ? { lte: dateOnlyToUtc(query.to) } : {}),
      };
    }
    if (query.type) where.type = query.type;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.accountId) where.accountId = query.accountId;
    if (query.minAmount || query.maxAmount) {
      where.amount = {
        ...(query.minAmount ? { gte: query.minAmount } : {}),
        ...(query.maxAmount ? { lte: query.maxAmount } : {}),
      };
    }
    if (query.search) {
      where.OR = [
        { description: { contains: query.search, mode: 'insensitive' } },
        { notes: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query.linkedEventId) {
      where.eventExpense = {
        is: {
          eventId: query.linkedEventId,
          event: { deletedAt: null },
        },
      };
    }

    const orderBy: Prisma.TransactionOrderByWithRelationInput[] =
      query.sort === 'date_asc'
        ? [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        : query.sort === 'amount_desc'
          ? [{ amount: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }]
          : query.sort === 'amount_asc'
            ? [{ amount: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }]
            : [{ transactionDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }];

    const [total, rows] = await Promise.all([
      this.prisma.transaction.count({ where }),
      this.prisma.transaction.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          account: true,
          category: true,
          eventExpense: { include: { event: true } },
          shoppingItem: true,
        },
      }),
    ]);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { displayName: true },
    });
    const displayName = user?.displayName ?? '';
    const expenseIds = rows.filter((row) => row.type === 'EXPENSE').map((row) => row.id);
    const refundMap = await this.refundedByOriginal(userId, expenseIds);

    const data = rows.map((row) => this.toListItem(row, displayName, refundMap.get(row.id) ?? 0n));
    return {
      data,
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  }

  private async refundedByOriginal(
    userId: string,
    originalIds: string[],
    db: DbClient | PrismaService = this.prisma,
  ): Promise<Map<string, bigint>> {
    const map = new Map<string, bigint>();
    if (originalIds.length === 0) return map;
    const grouped = await db.transaction.groupBy({
      by: ['originalTransactionId'],
      where: {
        userId,
        type: 'REFUND',
        deletedAt: null,
        originalTransactionId: { in: originalIds },
      },
      _sum: { amount: true },
    });
    for (const row of grouped) {
      if (row.originalTransactionId) {
        map.set(row.originalTransactionId, toCents(row._sum.amount));
      }
    }
    return map;
  }

  private toListItem(
    row: Prisma.TransactionGetPayload<{
      include: {
        account: true;
        category: true;
        eventExpense: { include: { event: true } };
        shoppingItem: true;
      };
    }>,
    displayName: string,
    refundedCents: bigint,
  ): TransactionListItemDto {
    const amountCents = toCents(row.amount);
    const isExpense = row.type === 'EXPENSE';
    const activeEvent =
      row.eventExpense && row.eventExpense.event && !row.eventExpense.event.deletedAt
        ? row.eventExpense.event
        : null;
    const activeShopping =
      row.shoppingItem && !row.shoppingItem.deletedAt ? row.shoppingItem : null;

    return {
      id: row.id,
      type: row.type,
      amount: centsToMoney(amountCents),
      currency: 'VND',
      transactionDate: formatDateOnly(row.transactionDate) ?? '',
      description: row.description,
      account: { id: row.account.id, name: row.account.name, type: row.account.type },
      category: {
        id: row.category.id,
        name: row.category.name,
        kind: row.category.kind,
        icon: row.category.icon,
        color: row.category.color,
      },
      refundedAmount: isExpense ? centsToMoney(refundedCents) : null,
      remainingRefundable: isExpense ? centsToMoney(amountCents - refundedCents) : null,
      attachmentsCount: 0,
      createdBy: { userId: row.userId, displayName },
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      links: {
        originalTransactionId: row.originalTransactionId,
        recurringRuleId: null,
        eventId: activeEvent ? activeEvent.id : null,
        shoppingItemId: activeShopping ? activeShopping.id : null,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Detail
  // ---------------------------------------------------------------------------

  async get(userId: string, id: string): Promise<TransactionDetailDto> {
    return this.buildDetail(userId, id, this.prisma);
  }

  async buildDetail(
    userId: string,
    id: string,
    db: DbClient | PrismaService = this.prisma,
  ): Promise<TransactionDetailDto> {
    const row = await db.transaction.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        account: true,
        category: true,
        originalTransaction: true,
        refunds: {
          where: { deletedAt: null },
          orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }],
        },
        eventExpense: { include: { event: true } },
        shoppingItem: true,
        user: { select: { displayName: true } },
      },
    });
    if (!row) throw notFound();

    const amountCents = toCents(row.amount);
    const refundedCents = row.refunds.reduce((sum, refund) => sum + toCents(refund.amount), 0n);
    const isExpense = row.type === 'EXPENSE';
    const activeEvent =
      row.eventExpense && row.eventExpense.event && !row.eventExpense.event.deletedAt
        ? row.eventExpense.event
        : null;
    const activeShopping =
      row.shoppingItem && !row.shoppingItem.deletedAt ? row.shoppingItem : null;

    return {
      id: row.id,
      type: row.type,
      amount: centsToMoney(amountCents),
      currency: 'VND',
      transactionDate: formatDateOnly(row.transactionDate) ?? '',
      description: row.description,
      notes: row.notes,
      account: {
        id: row.account.id,
        name: row.account.name,
        type: row.account.type,
        isArchived: row.account.isArchived,
      },
      category: {
        id: row.category.id,
        name: row.category.name,
        kind: row.category.kind,
        icon: row.category.icon,
        color: row.category.color,
      },
      refundedAmount: isExpense ? centsToMoney(refundedCents) : null,
      remainingRefundable: isExpense ? centsToMoney(amountCents - refundedCents) : null,
      refunds: row.refunds.map((refund) => ({
        id: refund.id,
        amount: centsToMoney(toCents(refund.amount)),
        transactionDate: formatDateOnly(refund.transactionDate) ?? '',
        description: refund.description,
        createdAt: refund.createdAt.toISOString(),
      })),
      attachments: [],
      links: {
        originalTransaction:
          row.type === 'REFUND' && row.originalTransaction
            ? {
                id: row.originalTransaction.id,
                description: row.originalTransaction.description,
                amount: centsToMoney(toCents(row.originalTransaction.amount)),
                transactionDate: formatDateOnly(row.originalTransaction.transactionDate) ?? '',
              }
            : null,
        recurring: null,
        event:
          activeEvent && row.eventExpense
            ? { id: activeEvent.id, title: activeEvent.title, expenseLineId: row.eventExpense.id }
            : null,
        shoppingItem: activeShopping ? { id: activeShopping.id, name: activeShopping.name } : null,
        assistantCapture: null,
      },
      createdBy: { userId: row.userId, displayName: row.user.displayName },
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    };
  }

  // ---------------------------------------------------------------------------
  // Create (with optional dryRun)
  // ---------------------------------------------------------------------------

  async create(
    userId: string,
    input: CreateTransactionInput,
    dryRun: boolean,
    tx?: Prisma.TransactionClient,
  ): Promise<TransactionDetailDto | TransactionDryRunResponse> {
    const timezone = await this.requireUserTimezone(userId, tx);
    if (!isWithinOneYearFuture(input.transactionDate, timezone)) {
      throw validationError('transactionDate', 'Date cannot be more than one year in the future.');
    }
    const categoryKind: CategoryKind = input.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
    const amountCents = toCents(input.amount);

    const execute = async (
      db: DbClient,
    ): Promise<TransactionDetailDto | TransactionDryRunResponse> => {
      const account = await this.requireActiveAccount(db, userId, input.accountId);
      await this.requireActiveCategory(db, userId, input.categoryId, categoryKind);

      const currentBalance = await this.balances.balanceCentsForAccount(userId, account, db);
      const delta = input.type === 'EXPENSE' ? -amountCents : amountCents;
      const projected = currentBalance + delta;
      const warnings: TransactionWarningDto[] = [];
      if (projected < 0n) {
        warnings.push({
          code: 'ACCOUNT_NEGATIVE',
          message: `This ${input.type === 'EXPENSE' ? 'expense' : 'income'} makes ${account.name} negative.`,
          projectedBalance: centsToMoney(projected),
        });
      }

      if (dryRun) {
        return {
          valid: true as const,
          warnings,
          projectedAccountBalance: centsToMoney(projected),
        };
      }

      const id = randomUUID();
      await db.transaction.create({
        data: {
          id,
          userId,
          accountId: input.accountId,
          categoryId: input.categoryId,
          type: input.type,
          amount: input.amount,
          currency: 'VND',
          transactionDate: dateOnlyToUtc(input.transactionDate),
          description: input.description,
          notes: input.notes ?? null,
        },
      });
      await this.activity.log(db, {
        userId,
        action: 'transaction.created',
        entityType: 'transaction',
        entityId: id,
        summary: `Created ${input.type === 'EXPENSE' ? 'expense' : 'income'} transaction`,
      });
      const detail = await this.buildDetail(userId, id, db);
      return warnings.length > 0 ? { ...detail, warnings } : detail;
    };

    // Caller-owned transaction (e.g. an approved proposal): participate in it and leave
    // post-commit side effects such as budget notifications to the owner.
    if (tx) return execute(tx);

    const result = await this.prisma.$transaction(execute);
    if (!dryRun) {
      await this.notifications?.evaluateBudgetsForTransactionDate(
        userId,
        dateOnlyToUtc(input.transactionDate),
      );
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // Update / delete
  // ---------------------------------------------------------------------------

  async update(
    userId: string,
    id: string,
    input: UpdateTransactionInput,
  ): Promise<TransactionDetailDto> {
    const timezone = await this.requireUserTimezone(userId);
    if (input.transactionDate && !isWithinOneYearFuture(input.transactionDate, timezone)) {
      throw validationError('transactionDate', 'Date cannot be more than one year in the future.');
    }

    const state: { previousDate?: Date } = {};
    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.transaction.findFirst({
        where: { id, userId, deletedAt: null },
        include: {
          account: true,
          refunds: { where: { deletedAt: null }, select: { amount: true } },
          shoppingItem: true,
        },
      });
      if (!existing) throw notFound();
      state.previousDate = existing.transactionDate;

      const refundedCents = existing.refunds.reduce(
        (sum, refund) => sum + toCents(refund.amount),
        0n,
      );
      const hasActiveRefunds = existing.refunds.length > 0;

      if (input.categoryId !== undefined) {
        if (existing.type === 'REFUND') {
          throw validationError('categoryId', 'Refund category cannot be changed.');
        }
        if (
          existing.type === 'EXPENSE' &&
          hasActiveRefunds &&
          input.categoryId !== existing.categoryId
        ) {
          throw conflict(
            API_ERROR_CODES.EXPENSE_HAS_REFUNDS,
            'Cannot change the category while refunds exist.',
            { refundedAmount: centsToMoney(refundedCents) },
          );
        }
        await this.requireActiveCategory(
          tx,
          userId,
          input.categoryId,
          existing.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
        );
      }

      if (input.amount !== undefined) {
        const newAmountCents = toCents(input.amount);
        if (existing.type === 'EXPENSE' && newAmountCents < refundedCents) {
          throw conflict(
            API_ERROR_CODES.EXPENSE_HAS_REFUNDS,
            'Amount cannot be lower than the refunded amount.',
            { refundedAmount: centsToMoney(refundedCents) },
          );
        }
        if (existing.type === 'REFUND' && existing.originalTransactionId) {
          const original = await tx.transaction.findFirst({
            where: { id: existing.originalTransactionId, userId },
          });
          if (!original) throw notFound();
          const otherRefunds = await tx.transaction.aggregate({
            where: {
              userId,
              originalTransactionId: original.id,
              type: 'REFUND',
              deletedAt: null,
              id: { not: existing.id },
            },
            _sum: { amount: true },
          });
          const remainingCents = toCents(original.amount) - toCents(otherRefunds._sum.amount);
          if (newAmountCents > remainingCents) {
            throw unprocessable(
              API_ERROR_CODES.REFUND_EXCEEDS_ORIGINAL,
              'Refund exceeds the remaining refundable amount.',
              { remainingRefundable: centsToMoney(remainingCents) },
            );
          }
        }
      }

      const data: Prisma.TransactionUpdateInput = {};
      if (input.amount !== undefined) data.amount = input.amount;
      if (input.categoryId !== undefined) data.category = { connect: { id: input.categoryId } };
      if (input.transactionDate !== undefined)
        data.transactionDate = dateOnlyToUtc(input.transactionDate);
      if (input.description !== undefined) data.description = input.description;
      if (input.notes !== undefined) data.notes = input.notes;

      await tx.transaction.update({ where: { id, userId }, data });

      if (input.amount !== undefined && existing.shoppingItem && !existing.shoppingItem.deletedAt) {
        await tx.shoppingItem.update({
          where: { id: existing.shoppingItem.id, userId },
          data: { actualPrice: input.amount },
        });
      }

      await this.activity.log(tx, {
        userId,
        action: 'transaction.updated',
        entityType: 'transaction',
        entityId: id,
        summary: 'Updated transaction',
      });

      const detail = await this.buildDetail(userId, id, tx);
      const balance = await this.balances.balanceCentsForAccount(userId, existing.account, tx);
      if (balance < 0n) {
        const warning: TransactionWarningDto = {
          code: 'ACCOUNT_NEGATIVE',
          message: `This transaction makes ${existing.account.name} negative.`,
          projectedBalance: centsToMoney(balance),
        };
        return { ...detail, warnings: [warning] };
      }
      return detail;
    });
    const dates = new Map<string, Date>();
    const currentDate = input.transactionDate
      ? dateOnlyToUtc(input.transactionDate)
      : state.previousDate;
    if (state.previousDate) dates.set(state.previousDate.toISOString(), state.previousDate);
    if (currentDate) dates.set(currentDate.toISOString(), currentDate);
    for (const date of dates.values()) {
      await this.notifications?.evaluateBudgetsForTransactionDate(userId, date);
    }
    return result;
  }

  async remove(userId: string, id: string): Promise<void> {
    const state: { date?: Date } = {};
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.transaction.findFirst({
        where: { id, userId, deletedAt: null },
        include: {
          refunds: { where: { deletedAt: null }, select: { id: true } },
          eventExpense: { include: { event: true } },
          shoppingItem: true,
        },
      });
      if (!existing) throw notFound();
      state.date = existing.transactionDate;

      if (existing.type === 'EXPENSE' && existing.refunds.length > 0) {
        throw conflict(
          API_ERROR_CODES.EXPENSE_HAS_REFUNDS,
          'Expense still has active refunds. Delete the refunds first.',
        );
      }
      if (
        existing.eventExpense &&
        existing.eventExpense.event &&
        !existing.eventExpense.event.deletedAt
      ) {
        throw conflict(
          API_ERROR_CODES.TRANSACTION_LINKED,
          'Transaction is linked to an active event cost line. Unlink it first.',
        );
      }
      if (existing.shoppingItem && !existing.shoppingItem.deletedAt) {
        throw conflict(
          API_ERROR_CODES.TRANSACTION_LINKED_TO_SHOPPING_ITEM,
          'Transaction backs a shopping purchase. Revert the purchase instead.',
        );
      }

      await tx.transaction.update({ where: { id, userId }, data: { deletedAt: new Date() } });
      await this.activity.log(tx, {
        userId,
        action: 'transaction.deleted',
        entityType: 'transaction',
        entityId: id,
        summary: 'Deleted transaction',
      });
    });
    if (state.date) {
      await this.notifications?.evaluateBudgetsForTransactionDate(userId, state.date);
    }
  }

  // ---------------------------------------------------------------------------
  // Refunds
  // ---------------------------------------------------------------------------

  async createRefund(
    userId: string,
    originalId: string,
    input: CreateRefundInput,
    outer?: Prisma.TransactionClient,
  ): Promise<RefundCreateResponse> {
    const execute = async (tx: Prisma.TransactionClient): Promise<RefundCreateResponse> => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM transactions
        WHERE id = ${originalId}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (locked.length === 0) throw notFound();

      const original = await tx.transaction.findFirst({
        where: { id: originalId, userId, deletedAt: null },
        include: { category: true, account: true },
      });
      if (!original) throw notFound();
      if (original.type !== 'EXPENSE') {
        throw unprocessable(
          API_ERROR_CODES.REFUND_ORIGINAL_INVALID,
          'Only an active expense transaction can be refunded.',
        );
      }

      const refunded = await tx.transaction.aggregate({
        where: {
          userId,
          originalTransactionId: original.id,
          type: 'REFUND',
          deletedAt: null,
        },
        _sum: { amount: true },
      });
      const refundedCents = toCents(refunded._sum.amount);
      const originalCents = toCents(original.amount);
      const remainingCents = originalCents - refundedCents;
      const refundCents = toCents(input.amount);
      if (refundCents > remainingCents) {
        throw unprocessable(
          API_ERROR_CODES.REFUND_EXCEEDS_ORIGINAL,
          'Refund exceeds the remaining refundable amount.',
          { remainingRefundable: centsToMoney(remainingCents) },
        );
      }

      const description = (
        input.description && input.description.trim().length > 0
          ? input.description.trim()
          : `Refund: ${original.description}`
      ).slice(0, 200);
      const refundId = randomUUID();
      await tx.transaction.create({
        data: {
          id: refundId,
          userId,
          accountId: original.accountId,
          categoryId: original.categoryId,
          type: 'REFUND',
          amount: input.amount,
          currency: original.currency,
          transactionDate: dateOnlyToUtc(input.transactionDate),
          description,
          originalTransactionId: original.id,
        },
      });
      await this.activity.log(tx, {
        userId,
        action: 'transaction.refunded',
        entityType: 'transaction',
        entityId: refundId,
        summary: 'Recorded a refund against an expense',
      });

      const newRefundedCents = refundedCents + refundCents;
      return {
        refund: {
          id: refundId,
          amount: centsToMoney(refundCents),
          currency: 'VND',
          transactionDate: input.transactionDate,
          description,
          category: {
            id: original.category.id,
            name: original.category.name,
            kind: original.category.kind,
            icon: original.category.icon,
            color: original.category.color,
          },
          account: {
            id: original.account.id,
            name: original.account.name,
            type: original.account.type,
          },
          links: {
            originalTransaction: {
              id: original.id,
              description: original.description,
            },
          },
        },
        original: {
          id: original.id,
          amount: centsToMoney(originalCents),
          refundedAmount: centsToMoney(newRefundedCents),
          remainingRefundable: centsToMoney(originalCents - newRefundedCents),
        },
      };
    };
    // A caller-owned transaction leaves the post-commit budget check to its owner.
    if (outer) return execute(outer);
    const result = await this.prisma.$transaction(execute);
    await this.notifications?.evaluateBudgetsForTransactionDate(
      userId,
      dateOnlyToUtc(input.transactionDate),
    );
    return result;
  }
}
