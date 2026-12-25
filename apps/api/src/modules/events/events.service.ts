import { randomUUID } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { Prisma, type EventChecklistItem, type EventScheduleItem } from '@prisma/client';
import {
  API_ERROR_CODES,
  type CreateChecklistItemInput,
  type CreateEventExpenseInput,
  type CreateEventInput,
  type CreateExpenseFromLineInput,
  type CreateScheduleItemInput,
  type EventChecklistItemDto,
  type EventCostLineDto,
  type EventDetailDto,
  type EventListQuery,
  type EventListResponse,
  type EventScheduleItemDto,
  type EventSummaryDto,
  type TransactionDetailDto,
  type UpdateChecklistItemInput,
  type UpdateEventExpenseInput,
  type UpdateEventInput,
  type UpdateScheduleItemInput,
} from '@finmate/contracts';
import { AccountBalanceService } from '../../common/account-balance.service';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable, validationError } from '../../common/api-error';
import {
  currentMonthBoundsInTimeZone,
  dateOnlyToUtc,
  formatDateOnly,
  isWithinOneYearFuture,
} from '../../common/date';
import {
  centsToMoney,
  decimalToMoney,
  decimalToMoneyRequired,
  percentOneDecimal,
  toCents,
} from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationEngineService } from '../notifications/notification-engine.service';
import { TransactionsService } from '../transactions/transactions.service';

const summaryInclude = {
  expenses: {
    include: {
      transaction: {
        include: {
          refunds: { where: { deletedAt: null }, select: { amount: true } },
        },
      },
    },
  },
  checklistItems: { select: { isDone: true } },
  shoppingItems: { where: { deletedAt: null }, select: { id: true } },
} satisfies Prisma.EventInclude;

const detailInclude = {
  expenses: {
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: {
      category: true,
      transaction: {
        include: {
          account: true,
          refunds: { where: { deletedAt: null }, select: { amount: true } },
        },
      },
    },
  },
  checklistItems: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
  scheduleItems: { orderBy: [{ sortOrder: 'asc' }, { startAt: 'asc' }] },
  shoppingItems: {
    where: { deletedAt: null },
    orderBy: [{ plannedPurchaseDate: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.EventInclude;

const costLineInclude = {
  category: true,
  transaction: {
    include: {
      account: true,
      refunds: { where: { deletedAt: null }, select: { amount: true } },
    },
  },
} satisfies Prisma.EventExpenseInclude;

type EventSummaryRow = Prisma.EventGetPayload<{ include: typeof summaryInclude }>;
type EventDetailRow = Prisma.EventGetPayload<{ include: typeof detailInclude }>;
type EventExpenseRow = Prisma.EventExpenseGetPayload<{ include: typeof costLineInclude }>;
type DbClient = Prisma.TransactionClient;

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactions: TransactionsService,
    private readonly balances: AccountBalanceService,
    private readonly activity: ActivityService,
    @Optional() private readonly notifications?: NotificationEngineService,
  ) {}

  async list(userId: string, query: EventListQuery): Promise<EventListResponse> {
    const timezone = await this.transactions.requireUserTimezone(userId);
    const month = currentMonthBoundsInTimeZone(timezone);
    const from = query.from ? new Date(query.from) : month.from;
    const to = query.to ? new Date(query.to) : month.to;
    if (to.getTime() <= from.getTime()) {
      throw validationError('to', 'to must be after from.');
    }

    const where: Prisma.EventWhereInput = {
      userId,
      deletedAt: null,
      startAt: { lt: to },
      endAt: { gt: from },
    };
    if (query.category) where.category = query.category;
    if (query.status) where.status = query.status;
    if (query.q) {
      where.OR = [
        { title: { contains: query.q, mode: 'insensitive' } },
        { location: { contains: query.q, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.event.findMany({
      where,
      orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }],
      include: summaryInclude,
    });
    return { data: rows.map((row) => this.summarize(row)) };
  }

  async create(
    userId: string,
    input: CreateEventInput,
    tx?: Prisma.TransactionClient,
  ): Promise<EventDetailDto> {
    const startMs = Date.parse(input.startAt);
    const endMs = Date.parse(input.endAt);
    if (endMs <= startMs) {
      throw unprocessable(API_ERROR_CODES.EVENT_TIME_INVALID, 'endAt must be after startAt.');
    }

    const lines: Array<{
      id: string;
      title: string;
      categoryId: string | null;
      plannedAmount: string;
      notes: string | null;
      sortOrder: number;
    }> = [];
    if (input.costLines) {
      input.costLines.forEach((line, index) => {
        lines.push({
          id: randomUUID(),
          title: line.title,
          categoryId: line.categoryId ?? null,
          plannedAmount: line.plannedAmount,
          notes: line.notes ?? null,
          sortOrder: line.sortOrder ?? index,
        });
      });
    } else if (input.estimatedBudget !== undefined) {
      lines.push({
        id: randomUUID(),
        title: 'General',
        categoryId: null,
        plannedAmount: input.estimatedBudget,
        notes: null,
        sortOrder: 0,
      });
    }

    const eventId = randomUUID();
    const execute = async (db: DbClient): Promise<EventDetailDto> => {
      for (const [index, line] of lines.entries()) {
        if (line.categoryId) {
          await this.transactions.requireActiveCategory(
            db,
            userId,
            line.categoryId,
            'EXPENSE',
            `costLines.${index}.categoryId`,
          );
        }
      }
      await db.event.create({
        data: {
          id: eventId,
          userId,
          title: input.title,
          description: input.description ?? null,
          location: input.location ?? null,
          category: input.category,
          startAt: new Date(input.startAt),
          endAt: new Date(input.endAt),
          allDay: input.allDay,
          status: input.status,
          reminderMinutesBefore: input.reminderMinutesBefore ?? null,
          notes: input.notes ?? null,
        },
      });
      if (lines.length > 0) {
        await db.eventExpense.createMany({
          data: lines.map((line) => ({
            id: line.id,
            userId,
            eventId,
            title: line.title,
            categoryId: line.categoryId,
            plannedAmount: line.plannedAmount,
            notes: line.notes,
            sortOrder: line.sortOrder,
          })),
        });
      }
      await this.activity.log(db, {
        userId,
        action: 'event.created',
        entityType: 'event',
        entityId: eventId,
        summary: `Created event ${input.title}`,
      });
      return this.get(userId, eventId, db);
    };

    if (tx) return execute(tx);
    return this.prisma.$transaction(execute);
  }

  /** Summaries for freshly created events (holiday import), in calendar order. */
  async summariesByIds(userId: string, ids: string[]): Promise<EventSummaryDto[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.event.findMany({
      where: { userId, id: { in: ids }, deletedAt: null },
      orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }],
      include: summaryInclude,
    });
    return rows.map((row) => this.summarize(row));
  }

  async get(
    userId: string,
    id: string,
    db: DbClient | PrismaService = this.prisma,
  ): Promise<EventDetailDto> {
    const row = await db.event.findFirst({
      where: { id, userId, deletedAt: null },
      include: detailInclude,
    });
    if (!row) throw notFound();
    return this.toDetail(row);
  }

  async update(userId: string, id: string, input: UpdateEventInput): Promise<EventDetailDto> {
    const existing = await this.prisma.event.findFirst({ where: { id, userId, deletedAt: null } });
    if (!existing) throw notFound();

    const startAt = input.startAt ? new Date(input.startAt) : existing.startAt;
    const endAt = input.endAt ? new Date(input.endAt) : existing.endAt;
    if (endAt.getTime() <= startAt.getTime()) {
      throw unprocessable(API_ERROR_CODES.EVENT_TIME_INVALID, 'endAt must be after startAt.');
    }

    const data: Prisma.EventUpdateInput = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description;
    if (input.location !== undefined) data.location = input.location;
    if (input.category !== undefined) data.category = input.category;
    if (input.startAt !== undefined) data.startAt = startAt;
    if (input.endAt !== undefined) data.endAt = endAt;
    if (input.allDay !== undefined) data.allDay = input.allDay;
    if (input.status !== undefined) data.status = input.status;
    if (input.reminderMinutesBefore !== undefined) {
      data.reminderMinutesBefore = input.reminderMinutesBefore;
    }
    if (input.notes !== undefined) data.notes = input.notes;

    await this.prisma.event.update({ where: { id, userId }, data });
    await this.activity.logDirect({
      userId,
      action: 'event.updated',
      entityType: 'event',
      entityId: id,
      summary: 'Updated event',
    });
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.event.findFirst({ where: { id, userId, deletedAt: null } });
    if (!existing) throw notFound();

    await this.prisma.$transaction(async (tx) => {
      await tx.event.update({ where: { id, userId }, data: { deletedAt: new Date() } });
      await tx.shoppingItem.updateMany({
        where: { userId, eventId: id },
        data: { eventId: null },
      });
      // Free linked transactions: a deleted event's line would otherwise block relinking them.
      await tx.eventExpense.updateMany({
        where: { userId, eventId: id, transactionId: { not: null } },
        data: { transactionId: null },
      });
      await this.activity.log(tx, {
        userId,
        action: 'event.deleted',
        entityType: 'event',
        entityId: id,
        summary: `Deleted event ${existing.title}`,
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Cost lines
  // ---------------------------------------------------------------------------

  async createExpense(
    userId: string,
    eventId: string,
    input: CreateEventExpenseInput,
  ): Promise<EventCostLineDto> {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, userId, deletedAt: null },
    });
    if (!event) throw notFound();

    const lineId = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      if (input.categoryId) {
        await this.transactions.requireActiveCategory(tx, userId, input.categoryId, 'EXPENSE');
      }
      let sortOrder = input.sortOrder;
      if (sortOrder === undefined) {
        const max = await tx.eventExpense.aggregate({
          where: { eventId, userId },
          _max: { sortOrder: true },
        });
        sortOrder = (max._max.sortOrder ?? -1) + 1;
      }
      await tx.eventExpense.create({
        data: {
          id: lineId,
          userId,
          eventId,
          title: input.title,
          categoryId: input.categoryId ?? null,
          plannedAmount: input.plannedAmount,
          notes: input.notes ?? null,
          sortOrder,
        },
      });
      await this.activity.log(tx, {
        userId,
        action: 'event.expense.created',
        entityType: 'event_expense',
        entityId: lineId,
        summary: 'Added event cost line',
      });
    });

    return this.getExpense(userId, lineId);
  }

  async updateExpense(
    userId: string,
    id: string,
    input: UpdateEventExpenseInput,
  ): Promise<EventCostLineDto> {
    const existing = await this.prisma.eventExpense.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();

    await this.prisma.$transaction(async (tx) => {
      if (input.categoryId !== undefined && input.categoryId !== null) {
        await this.transactions.requireActiveCategory(tx, userId, input.categoryId, 'EXPENSE');
      }
      const data: Prisma.EventExpenseUpdateInput = {};
      if (input.title !== undefined) data.title = input.title;
      if (input.categoryId !== undefined) {
        data.category = input.categoryId
          ? { connect: { id: input.categoryId } }
          : { disconnect: true };
      }
      if (input.plannedAmount !== undefined) data.plannedAmount = input.plannedAmount;
      if (input.notes !== undefined) data.notes = input.notes;
      if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
      await tx.eventExpense.update({ where: { id, userId }, data });
    });
    return this.getExpense(userId, id);
  }

  async removeExpense(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.eventExpense.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();
    if (existing.transactionId) {
      throw conflict(
        API_ERROR_CODES.EVENT_EXPENSE_LINKED,
        'Cost line is linked to a transaction. Unlink it first.',
      );
    }
    await this.prisma.eventExpense.delete({ where: { id, userId } });
    await this.activity.logDirect({
      userId,
      action: 'event.expense.deleted',
      entityType: 'event_expense',
      entityId: id,
      summary: 'Deleted event cost line',
    });
  }

  async linkTransaction(
    userId: string,
    lineId: string,
    transactionId: string,
  ): Promise<EventCostLineDto> {
    await this.prisma.$transaction(async (tx) => {
      const line = await tx.eventExpense.findFirst({
        where: { id: lineId, userId, event: { deletedAt: null } },
      });
      if (!line) throw notFound();
      const transaction = await tx.transaction.findFirst({
        where: { id: transactionId, userId, deletedAt: null },
      });
      if (!transaction || transaction.type !== 'EXPENSE') {
        throw validationError('transactionId', 'Transaction must be an active EXPENSE.');
      }
      const existingLink = await tx.eventExpense.findFirst({
        where: { userId, transactionId },
        select: { id: true },
      });
      if (existingLink) {
        throw conflict(
          API_ERROR_CODES.TRANSACTION_ALREADY_LINKED,
          'Transaction is already linked to an event cost line.',
        );
      }
      await tx.eventExpense.update({
        where: { id: lineId, userId },
        data: { transactionId },
      });
    });
    return this.getExpense(userId, lineId);
  }

  async unlinkTransaction(userId: string, lineId: string): Promise<EventCostLineDto> {
    const line = await this.prisma.eventExpense.findFirst({ where: { id: lineId, userId } });
    if (!line) throw notFound();
    await this.prisma.eventExpense.update({
      where: { id: lineId, userId },
      data: { transactionId: null },
    });
    return this.getExpense(userId, lineId);
  }

  async createTransactionForExpense(
    userId: string,
    lineId: string,
    input: CreateExpenseFromLineInput,
  ): Promise<{ expenseLine: EventCostLineDto; transaction: TransactionDetailDto }> {
    const timezone = await this.transactions.requireUserTimezone(userId);
    if (!isWithinOneYearFuture(input.transactionDate, timezone)) {
      throw validationError('transactionDate', 'Date cannot be more than one year in the future.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const line = await tx.eventExpense.findFirst({
        where: { id: lineId, userId, event: { deletedAt: null } },
      });
      if (!line) throw notFound();
      if (line.transactionId) {
        throw conflict(
          API_ERROR_CODES.EVENT_EXPENSE_LINKED,
          'Cost line already has a linked transaction.',
        );
      }
      const categoryId = input.categoryId ?? line.categoryId;
      if (!categoryId) {
        throw validationError(
          'categoryId',
          'Category is required when the cost line has no category.',
        );
      }
      const account = await this.transactions.requireActiveAccount(tx, userId, input.accountId);
      await this.transactions.requireActiveCategory(tx, userId, categoryId, 'EXPENSE');

      const transactionId = randomUUID();
      await tx.transaction.create({
        data: {
          id: transactionId,
          userId,
          accountId: input.accountId,
          categoryId,
          type: 'EXPENSE',
          amount: input.amount,
          currency: 'VND',
          transactionDate: dateOnlyToUtc(input.transactionDate),
          description: (input.description?.trim() || line.title).slice(0, 200),
          notes: input.notes ?? null,
        },
      });
      await tx.eventExpense.update({
        where: { id: lineId, userId },
        data: { transactionId },
      });
      const balance = await this.balances.balanceCentsForAccount(userId, account, tx);
      await this.activity.log(tx, {
        userId,
        action: 'transaction.created',
        entityType: 'transaction',
        entityId: transactionId,
        summary: 'Created event expense transaction',
      });
      return { transactionId, balance };
    });
    await this.notifications?.evaluateBudgetsForTransactionDate(
      userId,
      dateOnlyToUtc(input.transactionDate),
    );

    const expenseLine = await this.getExpense(userId, lineId);
    const transaction = await this.transactions.buildDetail(
      userId,
      result.transactionId,
      this.prisma,
    );
    const warnings =
      result.balance < 0n
        ? [
            {
              code: 'ACCOUNT_NEGATIVE' as const,
              message: 'This expense makes the account negative.',
              projectedBalance: centsToMoney(result.balance),
            },
          ]
        : undefined;
    return {
      expenseLine,
      transaction: warnings ? { ...transaction, warnings } : transaction,
    };
  }

  private async getExpense(userId: string, id: string): Promise<EventCostLineDto> {
    const row = await this.prisma.eventExpense.findFirst({
      where: { id, userId },
      include: costLineInclude,
    });
    if (!row) throw notFound();
    return this.toCostLine(row);
  }

  // ---------------------------------------------------------------------------
  // Schedule items
  // ---------------------------------------------------------------------------

  async createScheduleItem(
    userId: string,
    eventId: string,
    input: CreateScheduleItemInput,
  ): Promise<EventScheduleItemDto> {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, userId, deletedAt: null },
    });
    if (!event) throw notFound();
    if (input.endAt && Date.parse(input.endAt) < Date.parse(input.startAt)) {
      throw validationError('endAt', 'endAt must be at or after startAt.');
    }
    let sortOrder = input.sortOrder;
    if (sortOrder === undefined) {
      const max = await this.prisma.eventScheduleItem.aggregate({
        where: { eventId, userId },
        _max: { sortOrder: true },
      });
      sortOrder = (max._max.sortOrder ?? -1) + 1;
    }
    const created = await this.prisma.eventScheduleItem.create({
      data: {
        id: randomUUID(),
        userId,
        eventId,
        title: input.title,
        startAt: new Date(input.startAt),
        endAt: input.endAt ? new Date(input.endAt) : null,
        location: input.location ?? null,
        notes: input.notes ?? null,
        sortOrder,
      },
    });
    return this.toScheduleItem(created);
  }

  async updateScheduleItem(
    userId: string,
    id: string,
    input: UpdateScheduleItemInput,
  ): Promise<EventScheduleItemDto> {
    const existing = await this.prisma.eventScheduleItem.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();
    const startAt = input.startAt ? new Date(input.startAt) : existing.startAt;
    const endAt =
      input.endAt !== undefined ? (input.endAt ? new Date(input.endAt) : null) : existing.endAt;
    if (endAt && endAt.getTime() < startAt.getTime()) {
      throw validationError('endAt', 'endAt must be at or after startAt.');
    }
    const data: Prisma.EventScheduleItemUpdateInput = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.startAt !== undefined) data.startAt = startAt;
    if (input.endAt !== undefined) data.endAt = endAt;
    if (input.location !== undefined) data.location = input.location;
    if (input.notes !== undefined) data.notes = input.notes;
    if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
    const updated = await this.prisma.eventScheduleItem.update({ where: { id, userId }, data });
    return this.toScheduleItem(updated);
  }

  async removeScheduleItem(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.eventScheduleItem.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();
    await this.prisma.eventScheduleItem.delete({ where: { id, userId } });
  }

  // ---------------------------------------------------------------------------
  // Checklist items
  // ---------------------------------------------------------------------------

  async createChecklistItem(
    userId: string,
    eventId: string,
    input: CreateChecklistItemInput,
  ): Promise<EventChecklistItemDto> {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, userId, deletedAt: null },
    });
    if (!event) throw notFound();
    let sortOrder = input.sortOrder;
    if (sortOrder === undefined) {
      const max = await this.prisma.eventChecklistItem.aggregate({
        where: { eventId, userId },
        _max: { sortOrder: true },
      });
      sortOrder = (max._max.sortOrder ?? -1) + 1;
    }
    const created = await this.prisma.eventChecklistItem.create({
      data: {
        id: randomUUID(),
        userId,
        eventId,
        title: input.title,
        dueDate: input.dueDate ? dateOnlyToUtc(input.dueDate) : null,
        sortOrder,
      },
    });
    return this.toChecklistItem(created);
  }

  async updateChecklistItem(
    userId: string,
    id: string,
    input: UpdateChecklistItemInput,
  ): Promise<EventChecklistItemDto> {
    const existing = await this.prisma.eventChecklistItem.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();
    const data: Prisma.EventChecklistItemUpdateInput = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.isDone !== undefined) data.isDone = input.isDone;
    if (input.dueDate !== undefined) {
      data.dueDate = input.dueDate ? dateOnlyToUtc(input.dueDate) : null;
    }
    if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
    const updated = await this.prisma.eventChecklistItem.update({ where: { id, userId }, data });
    return this.toChecklistItem(updated);
  }

  async removeChecklistItem(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.eventChecklistItem.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();
    await this.prisma.eventChecklistItem.delete({ where: { id, userId } });
  }

  // ---------------------------------------------------------------------------
  // Mapping
  // ---------------------------------------------------------------------------

  private summarize(row: EventSummaryRow): EventSummaryDto {
    let estimatedCents = 0n;
    let actualCents = 0n;
    for (const line of row.expenses) {
      estimatedCents += toCents(line.plannedAmount);
      if (line.transaction) {
        const refunded = line.transaction.refunds.reduce(
          (sum, refund) => sum + toCents(refund.amount),
          0n,
        );
        actualCents += toCents(line.transaction.amount) - refunded;
      }
    }
    const done = row.checklistItems.filter((item) => item.isDone).length;
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      location: row.location,
      category: row.category as EventSummaryDto['category'],
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
      allDay: row.allDay,
      status: row.status as EventSummaryDto['status'],
      reminderMinutesBefore: row.reminderMinutesBefore,
      notes: row.notes,
      holidayKey: row.holidayKey,
      estimatedCost: centsToMoney(estimatedCents),
      actualCost: centsToMoney(actualCents),
      checklist: { done, total: row.checklistItems.length },
      shoppingCount: row.shoppingItems.length,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toDetail(row: EventDetailRow): EventDetailDto {
    const base = this.summarize(row as unknown as EventSummaryRow);
    let estimatedCents = 0n;
    let actualCents = 0n;
    const costLines: EventCostLineDto[] = row.expenses.map((line) => {
      const plannedCents = toCents(line.plannedAmount);
      estimatedCents += plannedCents;
      const mapped = this.toCostLine(line);
      actualCents += toCents(mapped.actualAmount);
      return mapped;
    });
    return {
      ...base,
      costLines,
      totals: {
        estimatedCost: centsToMoney(estimatedCents),
        actualCost: centsToMoney(actualCents),
        variance: centsToMoney(estimatedCents - actualCents),
        utilizationPercent: percentOneDecimal(actualCents, estimatedCents),
      },
      scheduleItems: row.scheduleItems.map((item) => this.toScheduleItem(item)),
      checklistItems: row.checklistItems.map((item) => this.toChecklistItem(item)),
      shoppingItems: row.shoppingItems.map((item) => ({
        id: item.id,
        name: item.name,
        status: item.status,
        estimatedPrice: decimalToMoney(item.estimatedPrice),
        actualPrice: decimalToMoney(item.actualPrice),
        plannedPurchaseDate: formatDateOnly(item.plannedPurchaseDate),
        priority: item.priority,
      })),
      attachments: [],
    };
  }

  private toCostLine(line: EventExpenseRow): EventCostLineDto {
    const plannedCents = toCents(line.plannedAmount);
    let actualCents = 0n;
    let refundedCents = 0n;
    if (line.transaction) {
      refundedCents = line.transaction.refunds.reduce(
        (sum, refund) => sum + toCents(refund.amount),
        0n,
      );
      actualCents = toCents(line.transaction.amount) - refundedCents;
    }
    return {
      id: line.id,
      title: line.title,
      category: line.category
        ? {
            id: line.category.id,
            name: line.category.name,
            icon: line.category.icon,
            color: line.category.color,
          }
        : null,
      plannedAmount: centsToMoney(plannedCents),
      actualAmount: centsToMoney(actualCents),
      variance: centsToMoney(plannedCents - actualCents),
      transaction: line.transaction
        ? {
            id: line.transaction.id,
            type: line.transaction.type,
            amount: decimalToMoneyRequired(line.transaction.amount),
            refundedAmount: centsToMoney(refundedCents),
            transactionDate: formatDateOnly(line.transaction.transactionDate) ?? '',
            description: line.transaction.description,
            account: {
              id: line.transaction.account.id,
              name: line.transaction.account.name,
            },
          }
        : null,
      notes: line.notes,
      sortOrder: line.sortOrder,
    };
  }

  private toScheduleItem(item: EventScheduleItem): EventScheduleItemDto {
    return {
      id: item.id,
      title: item.title,
      startAt: item.startAt.toISOString(),
      endAt: item.endAt ? item.endAt.toISOString() : null,
      location: item.location,
      notes: item.notes,
      sortOrder: item.sortOrder,
    };
  }

  private toChecklistItem(item: EventChecklistItem): EventChecklistItemDto {
    return {
      id: item.id,
      title: item.title,
      isDone: item.isDone,
      dueDate: formatDateOnly(item.dueDate),
      sortOrder: item.sortOrder,
    };
  }
}
