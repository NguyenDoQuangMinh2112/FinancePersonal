import { randomUUID } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  type CreateShoppingItemInput,
  type MarkPurchasedInput,
  type ShoppingItemDto,
  type ShoppingListQuery,
  type ShoppingListResponse,
  type TransactionDetailDto,
  type UpdateShoppingItemInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, validationError } from '../../common/api-error';
import {
  currentMonthBoundsInTimeZone,
  dateOnlyToUtc,
  formatDateOnly,
  todayInTimeZone,
} from '../../common/date';
import { centsToMoney, decimalToMoney, toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationEngineService } from '../notifications/notification-engine.service';
import { TransactionsService } from '../transactions/transactions.service';

const shoppingInclude = {
  event: { select: { id: true, title: true, deletedAt: true } },
} satisfies Prisma.ShoppingItemInclude;

type ShoppingRow = Prisma.ShoppingItemGetPayload<{ include: typeof shoppingInclude }>;

const PRIORITY_RANK: Record<string, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 };

@Injectable()
export class ShoppingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactions: TransactionsService,
    private readonly activity: ActivityService,
    @Optional() private readonly notifications?: NotificationEngineService,
  ) {}

  async list(userId: string, query: ShoppingListQuery): Promise<ShoppingListResponse> {
    const timezone = await this.transactions.requireUserTimezone(userId);
    const today = todayInTimeZone(timezone);
    const month = currentMonthBoundsInTimeZone(timezone);

    const where: Prisma.ShoppingItemWhereInput = { userId, deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.eventId) where.eventId = query.eventId;
    if (query.savingsGoalId) where.savingsGoalId = query.savingsGoalId;
    if (query.from || query.to) {
      where.plannedPurchaseDate = {
        ...(query.from ? { gte: dateOnlyToUtc(query.from) } : {}),
        ...(query.to ? { lte: dateOnlyToUtc(query.to) } : {}),
      };
    }
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { notes: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.shoppingItem.findMany({ where, include: shoppingInclude });

    let plannedCents = 0n;
    let overdueCount = 0;
    let purchasedCents = 0n;
    for (const row of rows) {
      if (row.status === 'PLANNED') {
        if (row.estimatedPrice !== null) plannedCents += toCents(row.estimatedPrice);
        const plannedDate = formatDateOnly(row.plannedPurchaseDate);
        if (plannedDate && plannedDate < today) overdueCount += 1;
      }
      if (
        row.status === 'PURCHASED' &&
        row.actualPrice !== null &&
        row.purchasedAt &&
        row.purchasedAt.getTime() >= month.from.getTime() &&
        row.purchasedAt.getTime() < month.to.getTime()
      ) {
        purchasedCents += toCents(row.actualPrice);
      }
    }

    const sorted = [...rows].sort((a, b) => this.compareRows(a, b, query.sort));
    const total = sorted.length;
    const start = (query.page - 1) * query.pageSize;
    const data = sorted.slice(start, start + query.pageSize).map((row) => this.toDto(row));
    return {
      data,
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
      summary: {
        plannedEstimatedTotal: centsToMoney(plannedCents),
        overdueCount,
        purchasedActualThisMonth: centsToMoney(purchasedCents),
      },
    };
  }

  async get(userId: string, id: string): Promise<ShoppingItemDto> {
    return this.getDto(userId, id);
  }

  async create(userId: string, input: CreateShoppingItemInput): Promise<ShoppingItemDto> {
    const id = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      if (input.eventId) await this.requireActiveEvent(tx, userId, input.eventId);
      this.assertNoSavingsGoal(input.savingsGoalId);
      await tx.shoppingItem.create({
        data: {
          id,
          userId,
          name: input.name,
          url: input.url ?? null,
          estimatedPrice: input.estimatedPrice ?? null,
          plannedPurchaseDate: input.plannedPurchaseDate
            ? dateOnlyToUtc(input.plannedPurchaseDate)
            : null,
          priority: input.priority ?? 'MEDIUM',
          status: 'PLANNED',
          eventId: input.eventId ?? null,
          savingsGoalId: null,
          notes: input.notes ?? null,
        },
      });
      await this.activity.log(tx, {
        userId,
        action: 'shopping.created',
        entityType: 'shopping_item',
        entityId: id,
        summary: `Added shopping item ${input.name}`,
      });
    });
    return this.getDto(userId, id);
  }

  async update(
    userId: string,
    id: string,
    input: UpdateShoppingItemInput,
  ): Promise<ShoppingItemDto> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.shoppingItem.findFirst({
        where: { id, userId, deletedAt: null },
      });
      if (!existing) throw notFound();

      this.assertNoSavingsGoal(input.savingsGoalId);

      if (existing.status === 'PURCHASED') {
        const blocked: Array<[keyof UpdateShoppingItemInput, string]> = [
          ['plannedPurchaseDate', 'plannedPurchaseDate'],
          ['priority', 'priority'],
          ['eventId', 'eventId'],
          ['status', 'status'],
        ];
        for (const [key, path] of blocked) {
          if (input[key] !== undefined) {
            throw validationError(
              path,
              'This field cannot be changed while the item is purchased.',
            );
          }
        }
      } else if (input.actualPrice !== undefined) {
        throw validationError('actualPrice', 'Only purchased items can have an actual price.');
      }

      if (input.eventId !== undefined && input.eventId !== null) {
        await this.requireActiveEvent(tx, userId, input.eventId);
      }

      const data: Prisma.ShoppingItemUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.url !== undefined) data.url = input.url;
      if (input.estimatedPrice !== undefined) data.estimatedPrice = input.estimatedPrice;
      if (input.plannedPurchaseDate !== undefined) {
        data.plannedPurchaseDate = input.plannedPurchaseDate
          ? dateOnlyToUtc(input.plannedPurchaseDate)
          : null;
      }
      if (input.priority !== undefined) data.priority = input.priority;
      if (input.status !== undefined) data.status = input.status;
      if (input.notes !== undefined) data.notes = input.notes;
      if (input.eventId !== undefined) {
        data.event = input.eventId ? { connect: { id: input.eventId } } : { disconnect: true };
      }
      if (input.savingsGoalId === null) data.savingsGoal = { disconnect: true };

      if (existing.status === 'PURCHASED' && input.actualPrice !== undefined) {
        const newCents = toCents(input.actualPrice);
        if (existing.transactionId) {
          const linkedTx = await tx.transaction.findFirst({
            where: { id: existing.transactionId, userId, deletedAt: null },
          });
          if (linkedTx) {
            const refunded = await tx.transaction.aggregate({
              where: {
                userId,
                originalTransactionId: linkedTx.id,
                type: 'REFUND',
                deletedAt: null,
              },
              _sum: { amount: true },
            });
            const refundedCents = toCents(refunded._sum.amount);
            if (newCents < refundedCents) {
              throw conflict(
                API_ERROR_CODES.EXPENSE_HAS_REFUNDS,
                'Actual price cannot be lower than the refunded amount.',
                { refundedAmount: centsToMoney(refundedCents) },
              );
            }
            await tx.transaction.update({
              where: { id: linkedTx.id, userId },
              data: { amount: input.actualPrice },
            });
          }
        }
        data.actualPrice = input.actualPrice;
      }

      await tx.shoppingItem.update({ where: { id, userId }, data });
      await this.activity.log(tx, {
        userId,
        action: 'shopping.updated',
        entityType: 'shopping_item',
        entityId: id,
        summary: 'Updated shopping item',
      });
    });
    return this.getDto(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.shoppingItem.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) throw notFound();
    if (existing.status === 'PURCHASED') {
      throw conflict(
        API_ERROR_CODES.SHOPPING_ITEM_ALREADY_PURCHASED,
        'Purchased items cannot be deleted. Revert the purchase first.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.shoppingItem.update({ where: { id, userId }, data: { deletedAt: new Date() } });
      await this.activity.log(tx, {
        userId,
        action: 'shopping.deleted',
        entityType: 'shopping_item',
        entityId: id,
        summary: `Deleted shopping item ${existing.name}`,
      });
    });
  }

  async markPurchased(
    userId: string,
    id: string,
    input: MarkPurchasedInput,
  ): Promise<{ item: ShoppingItemDto; transaction: TransactionDetailDto }> {
    const transactionId = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      await this.lockItem(tx, userId, id);
      const item = await tx.shoppingItem.findFirst({ where: { id, userId, deletedAt: null } });
      if (!item) throw notFound();
      if (item.status === 'PURCHASED' || item.transactionId) {
        throw conflict(
          API_ERROR_CODES.SHOPPING_ITEM_ALREADY_PURCHASED,
          'Shopping item is already marked as purchased.',
        );
      }
      if (item.status !== 'PLANNED') {
        throw conflict(
          API_ERROR_CODES.SHOPPING_ITEM_NOT_PLANNED,
          'Only planned items can be marked as purchased.',
        );
      }

      await this.transactions.requireActiveAccount(tx, userId, input.accountId);
      await this.transactions.requireActiveCategory(tx, userId, input.categoryId, 'EXPENSE');

      await tx.transaction.create({
        data: {
          id: transactionId,
          userId,
          accountId: input.accountId,
          categoryId: input.categoryId,
          type: 'EXPENSE',
          amount: input.actualPrice,
          currency: 'VND',
          transactionDate: dateOnlyToUtc(input.purchaseDate),
          description: item.name.slice(0, 200),
          notes: null,
        },
      });

      if (item.eventId) {
        const event = await tx.event.findFirst({
          where: { id: item.eventId, userId, deletedAt: null },
        });
        if (event) {
          const max = await tx.eventExpense.aggregate({
            where: { eventId: event.id, userId },
            _max: { sortOrder: true },
          });
          await tx.eventExpense.create({
            data: {
              id: randomUUID(),
              userId,
              eventId: event.id,
              title: item.name.slice(0, 120),
              categoryId: input.categoryId,
              plannedAmount: item.estimatedPrice ?? '0.00',
              transactionId,
              sortOrder: (max._max.sortOrder ?? -1) + 1,
            },
          });
        }
      }

      await tx.shoppingItem.update({
        where: { id, userId },
        data: {
          status: 'PURCHASED',
          actualPrice: input.actualPrice,
          transactionId,
          purchasedAt: new Date(),
        },
      });
      await this.activity.log(tx, {
        userId,
        action: 'shopping.purchased',
        entityType: 'shopping_item',
        entityId: id,
        summary: `Purchased ${item.name}`,
      });
    });

    const item = await this.getDto(userId, id);
    const transaction = await this.transactions.buildDetail(userId, transactionId, this.prisma);
    await this.notifications?.evaluateBudgetsForTransactionDate(
      userId,
      dateOnlyToUtc(input.purchaseDate),
    );
    return { item, transaction };
  }

  async revertPurchase(userId: string, id: string): Promise<{ item: ShoppingItemDto }> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockItem(tx, userId, id);
      const item = await tx.shoppingItem.findFirst({ where: { id, userId, deletedAt: null } });
      if (!item) throw notFound();
      if (item.status !== 'PURCHASED' || !item.transactionId) {
        throw conflict(
          API_ERROR_CODES.SHOPPING_ITEM_NOT_PURCHASED,
          'Shopping item is not marked as purchased.',
        );
      }

      const linked = await tx.transaction.findFirst({
        where: { id: item.transactionId, userId },
      });
      if (linked) {
        const refunded = await tx.transaction.aggregate({
          where: {
            userId,
            originalTransactionId: linked.id,
            type: 'REFUND',
            deletedAt: null,
          },
          _sum: { amount: true },
        });
        if (toCents(refunded._sum.amount) > 0n) {
          throw conflict(
            API_ERROR_CODES.SHOPPING_ITEM_HAS_REFUNDS,
            'The linked expense has active refunds. Delete the refunds first.',
          );
        }
        if (!linked.deletedAt) {
          await tx.transaction.update({
            where: { id: linked.id, userId },
            data: { deletedAt: new Date() },
          });
        }
      }
      await tx.eventExpense.deleteMany({
        where: { userId, transactionId: item.transactionId },
      });
      await tx.shoppingItem.update({
        where: { id, userId },
        data: {
          status: 'PLANNED',
          actualPrice: null,
          transactionId: null,
          purchasedAt: null,
        },
      });
      await this.activity.log(tx, {
        userId,
        action: 'shopping.reverted',
        entityType: 'shopping_item',
        entityId: id,
        summary: `Reverted purchase of ${item.name}`,
      });
    });
    return { item: await this.getDto(userId, id) };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async lockItem(tx: Prisma.TransactionClient, userId: string, id: string): Promise<void> {
    await tx.$queryRaw`
      SELECT id FROM shopping_items
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
      FOR UPDATE
    `;
  }

  private async getDto(userId: string, id: string): Promise<ShoppingItemDto> {
    const row = await this.prisma.shoppingItem.findFirst({
      where: { id, userId, deletedAt: null },
      include: shoppingInclude,
    });
    if (!row) throw notFound();
    return this.toDto(row);
  }

  private toDto(row: ShoppingRow): ShoppingItemDto {
    const activeEvent = row.event && !row.event.deletedAt ? row.event : null;
    return {
      id: row.id,
      name: row.name,
      url: row.url,
      estimatedPrice: decimalToMoney(row.estimatedPrice),
      actualPrice: decimalToMoney(row.actualPrice),
      plannedPurchaseDate: formatDateOnly(row.plannedPurchaseDate),
      priority: row.priority,
      status: row.status,
      notes: row.notes,
      event: activeEvent ? { id: activeEvent.id, title: activeEvent.title } : null,
      savingsGoal: null,
      transactionId: row.transactionId,
      purchasedAt: row.purchasedAt ? row.purchasedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async requireActiveEvent(
    tx: Prisma.TransactionClient,
    userId: string,
    eventId: string,
    path = 'eventId',
  ): Promise<void> {
    const event = await tx.event.findFirst({
      where: { id: eventId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!event) throw validationError(path, 'Event does not exist.');
  }

  private assertNoSavingsGoal(savingsGoalId: string | null | undefined): void {
    if (savingsGoalId !== undefined && savingsGoalId !== null) {
      throw validationError('savingsGoalId', 'Savings goal does not exist.');
    }
  }

  private compareRows(a: ShoppingRow, b: ShoppingRow, sort: ShoppingListQuery['sort']): number {
    if (sort === 'priority_desc') {
      const diff = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
      if (diff !== 0) return diff;
    }
    if (sort === 'price_desc') {
      const aPrice = a.estimatedPrice !== null ? toCents(a.estimatedPrice) : -1n;
      const bPrice = b.estimatedPrice !== null ? toCents(b.estimatedPrice) : -1n;
      if (aPrice !== bPrice) return aPrice > bPrice ? -1 : 1;
    }
    const aDate = formatDateOnly(a.plannedPurchaseDate);
    const bDate = formatDateOnly(b.plannedPurchaseDate);
    if (aDate !== bDate) {
      if (!aDate) return 1;
      if (!bDate) return -1;
      return aDate < bDate ? -1 : 1;
    }
    return a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
  }
}
