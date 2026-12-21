import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  API_ERROR_CODES,
  type CreateRecurringInput,
  type RecurringOccurrenceDto,
  type RecurringOccurrenceListResponse,
  type RecurringOccurrencesQuery,
  type RecurringRuleDetailDto,
  type RecurringRuleDto,
  type RecurringRuleListResponse,
  type RecurringType,
  type UpdateRecurringInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable, validationError } from '../../common/api-error';
import { dateOnlyToUtc, formatDateOnly, todayInTimeZone } from '../../common/date';
import { centsToMoney, toCents } from '../../common/money';
import { firstOccurrenceOnOrAfter } from '../../domain/dates/recurring';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

const ruleInclude = {
  category: { select: { id: true, name: true, kind: true } },
  account: { select: { id: true, name: true, type: true } },
} satisfies Prisma.RecurringTransactionInclude;

type RuleRow = Prisma.RecurringTransactionGetPayload<{ include: typeof ruleInclude }>;

@Injectable()
export class RecurringTransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  private async timezoneFor(userId: string): Promise<string> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { timezone: true },
    });
    if (!user) throw notFound();
    return user.timezone;
  }

  private toDto(rule: RuleRow): RecurringRuleDto {
    return {
      id: rule.id,
      type: rule.type as RecurringType,
      amount: centsToMoney(toCents(rule.amount)),
      currency: 'VND',
      category: {
        id: rule.category.id,
        name: rule.category.name,
        kind: rule.category.kind,
      },
      account: {
        id: rule.account.id,
        name: rule.account.name,
        type: rule.account.type,
      },
      description: rule.description,
      notes: rule.notes,
      frequency: rule.frequency,
      interval: rule.interval,
      startDate: formatDateOnly(rule.startDate) ?? '',
      endDate: formatDateOnly(rule.endDate),
      nextOccurrenceDate: formatDateOnly(rule.nextOccurrenceDate) ?? '',
      isActive: rule.isActive,
      createdAt: rule.createdAt.toISOString(),
      updatedAt: rule.updatedAt.toISOString(),
    };
  }

  private async validateCategory(
    client: Prisma.TransactionClient | PrismaService,
    userId: string,
    categoryId: string,
    type: RecurringType,
  ): Promise<void> {
    const category = await client.category.findFirst({ where: { id: categoryId, userId } });
    if (!category) throw validationError('categoryId', 'Category does not exist.');
    const expected = type === 'INCOME' ? 'INCOME' : 'EXPENSE';
    if (category.kind !== expected) {
      throw unprocessable(
        API_ERROR_CODES.CATEGORY_KIND_MISMATCH,
        'Category kind does not match the recurring transaction type.',
      );
    }
    if (category.isArchived) throw validationError('categoryId', 'Category is archived.');
  }

  private async validateAccount(
    client: Prisma.TransactionClient | PrismaService,
    userId: string,
    accountId: string,
  ): Promise<void> {
    const account = await client.account.findFirst({ where: { id: accountId, userId } });
    if (!account) throw validationError('accountId', 'Account does not exist.');
    if (account.isArchived) {
      throw unprocessable(API_ERROR_CODES.ACCOUNT_ARCHIVED, 'The selected account is archived.');
    }
  }

  async list(userId: string, query: {
    includeInactive?: boolean;
    type?: RecurringType;
  }): Promise<RecurringRuleListResponse> {
    const where: Prisma.RecurringTransactionWhereInput = { userId, deletedAt: null };
    if (!query.includeInactive) where.isActive = true;
    if (query.type) where.type = query.type;

    const rows = await this.prisma.recurringTransaction.findMany({
      where,
      include: ruleInclude,
      orderBy: [{ isActive: 'desc' }, { nextOccurrenceDate: 'asc' }, { createdAt: 'asc' }],
    });
    return { data: rows.map((row) => this.toDto(row)) };
  }

  async create(userId: string, input: CreateRecurringInput): Promise<RecurringRuleDto> {
    const timeZone = await this.timezoneFor(userId);
    const today = todayInTimeZone(timeZone);
    if (input.startDate < today) {
      throw validationError('startDate', 'startDate must be today or later.');
    }
    if (input.endDate && input.endDate < input.startDate) {
      throw validationError('endDate', 'endDate must be on or after startDate.');
    }

    const id = randomUUID();
    return this.prisma.$transaction(async (tx) => {
      await this.validateCategory(tx, userId, input.categoryId, input.type);
      await this.validateAccount(tx, userId, input.accountId);
      await tx.recurringTransaction.create({
        data: {
          id,
          userId,
          accountId: input.accountId,
          categoryId: input.categoryId,
          type: input.type,
          amount: input.amount,
          currency: 'VND',
          description: input.description,
          notes: input.notes ?? null,
          frequency: input.frequency,
          interval: input.interval,
          startDate: dateOnlyToUtc(input.startDate),
          endDate: input.endDate ? dateOnlyToUtc(input.endDate) : null,
          nextOccurrenceDate: dateOnlyToUtc(input.startDate),
          isActive: true,
        },
      });
      await this.activity.log(tx, {
        userId,
        action: 'recurring_rule.created',
        entityType: 'recurring_rule',
        entityId: id,
        summary: `Created recurring ${input.frequency.toLowerCase()} ${
          input.type === 'EXPENSE' ? 'expense' : 'income'
        }: ${input.description}`,
      });
      const created = await tx.recurringTransaction.findUnique({ where: { id }, include: ruleInclude });
      if (!created) throw notFound();
      return this.toDto(created);
    });
  }

  async get(userId: string, id: string): Promise<RecurringRuleDetailDto> {
    const rule = await this.prisma.recurringTransaction.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        ...ruleInclude,
        _count: { select: { occurrences: true } },
      },
    });
    if (!rule) throw notFound();
    return {
      ...this.toDto(rule),
      occurrencesCount: rule._count.occurrences,
    };
  }

  async update(
    userId: string,
    id: string,
    input: UpdateRecurringInput,
  ): Promise<RecurringRuleDto> {
    const timeZone = await this.timezoneFor(userId);
    const today = todayInTimeZone(timeZone);

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM recurring_transactions
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (locked.length === 0) throw notFound();

      const existing = await tx.recurringTransaction.findUnique({
        where: { id },
        include: ruleInclude,
      });
      if (!existing) throw notFound();

      const scheduleTouched =
        input.frequency !== undefined ||
        input.interval !== undefined ||
        input.startDate !== undefined;

      if (scheduleTouched) {
        const occurrencesCount = await tx.recurringOccurrence.count({
          where: { recurringRuleId: id },
        });
        if (occurrencesCount > 0) {
          throw unprocessable(
            API_ERROR_CODES.RECURRING_RULE_LOCKED,
            'Schedule fields cannot be changed after occurrences have been generated.',
          );
        }
      }

      const existingStart = formatDateOnly(existing.startDate) ?? '';
      const existingEnd = formatDateOnly(existing.endDate);
      const nextFrequency = input.frequency ?? existing.frequency;
      const nextInterval = input.interval ?? existing.interval;
      const nextStart = input.startDate ?? existingStart;
      const nextEnd =
        input.endDate !== undefined
          ? (input.endDate ?? null)
          : existingEnd;

      if (input.endDate !== undefined && input.endDate !== null && input.endDate < today) {
        throw validationError('endDate', 'endDate must be today or later.');
      }
      if (nextEnd && nextEnd < nextStart) {
        throw validationError('endDate', 'endDate must be on or after startDate.');
      }

      if (input.categoryId !== undefined) {
        await this.validateCategory(tx, userId, input.categoryId, existing.type as RecurringType);
      }
      if (input.accountId !== undefined) {
        await this.validateAccount(tx, userId, input.accountId);
      }

      let nextOccurrenceDate: string;
      let nextIsActive = existing.isActive;
      if (scheduleTouched) {
        const first = firstOccurrenceOnOrAfter(nextStart, nextFrequency, nextInterval, today);
        nextOccurrenceDate = first.date;
        if (nextEnd && nextOccurrenceDate > nextEnd) nextIsActive = false;
      } else {
        nextOccurrenceDate = formatDateOnly(existing.nextOccurrenceDate) ?? nextStart;
        if (input.endDate !== undefined && nextEnd && nextOccurrenceDate > nextEnd) {
          nextIsActive = false;
        }
      }

      const data: Prisma.RecurringTransactionUpdateInput = {
        frequency: nextFrequency,
        interval: nextInterval,
        startDate: dateOnlyToUtc(nextStart),
        endDate: nextEnd ? dateOnlyToUtc(nextEnd) : null,
        nextOccurrenceDate: dateOnlyToUtc(nextOccurrenceDate),
        isActive: nextIsActive,
      };
      if (input.amount !== undefined) data.amount = input.amount;
      if (input.description !== undefined) data.description = input.description;
      if (input.notes !== undefined) data.notes = input.notes;
      if (input.categoryId !== undefined) {
        data.category = { connect: { id: input.categoryId } };
      }
      if (input.accountId !== undefined) {
        data.account = { connect: { id: input.accountId } };
      }

      await tx.recurringTransaction.update({ where: { id }, data });
      await this.activity.log(tx, {
        userId,
        action: 'recurring_rule.updated',
        entityType: 'recurring_rule',
        entityId: id,
        summary: `Updated recurring rule: ${input.description ?? existing.description}`,
      });
      const updated = await tx.recurringTransaction.findUnique({ where: { id }, include: ruleInclude });
      if (!updated) throw notFound();
      return this.toDto(updated);
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.recurringTransaction.findFirst({
        where: { id, userId, deletedAt: null },
        select: { id: true, description: true },
      });
      if (!existing) throw notFound();
      await tx.recurringTransaction.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
      await this.activity.log(tx, {
        userId,
        action: 'recurring_rule.deleted',
        entityType: 'recurring_rule',
        entityId: id,
        summary: `Deleted recurring rule: ${existing.description}`,
      });
    });
  }

  async pause(userId: string, id: string): Promise<RecurringRuleDto> {
    const existing = await this.prisma.recurringTransaction.findFirst({
      where: { id, userId, deletedAt: null },
      include: ruleInclude,
    });
    if (!existing) throw notFound();
    if (!existing.isActive) return this.toDto(existing);

    const updated = await this.prisma.$transaction(async (tx) => {
      const rule = await tx.recurringTransaction.update({
        where: { id },
        data: { isActive: false },
        include: ruleInclude,
      });
      await this.activity.log(tx, {
        userId,
        action: 'recurring_rule.paused',
        entityType: 'recurring_rule',
        entityId: id,
        summary: `Paused recurring rule: ${rule.description}`,
      });
      return rule;
    });
    return this.toDto(updated);
  }

  async resume(userId: string, id: string): Promise<RecurringRuleDto> {
    const timeZone = await this.timezoneFor(userId);
    const today = todayInTimeZone(timeZone);

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM recurring_transactions
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (locked.length === 0) throw notFound();
      const existing = await tx.recurringTransaction.findUnique({
        where: { id },
        include: ruleInclude,
      });
      if (!existing) throw notFound();
      if (existing.isActive) return existing;

      const anchor = formatDateOnly(existing.startDate) ?? '';
      const currentNext = formatDateOnly(existing.nextOccurrenceDate) ?? anchor;
      const endDate = formatDateOnly(existing.endDate);

      if (endDate && currentNext > endDate) {
        throw conflict(API_ERROR_CODES.RECURRING_ENDED, 'This recurring rule has ended.');
      }

      const first = firstOccurrenceOnOrAfter(anchor, existing.frequency, existing.interval, today);
      const candidate = first.date > currentNext ? first.date : currentNext;
      if (endDate && candidate > endDate) {
        throw conflict(API_ERROR_CODES.RECURRING_ENDED, 'This recurring rule has ended.');
      }

      const rule = await tx.recurringTransaction.update({
        where: { id },
        data: {
          isActive: true,
          nextOccurrenceDate: dateOnlyToUtc(candidate),
        },
        include: ruleInclude,
      });
      await this.activity.log(tx, {
        userId,
        action: 'recurring_rule.resumed',
        entityType: 'recurring_rule',
        entityId: id,
        summary: `Resumed recurring rule: ${rule.description}`,
        metadata: { nextOccurrenceDate: candidate },
      });
      return rule;
    });
    return this.toDto(updated);
  }

  async occurrences(
    userId: string,
    id: string,
    query: RecurringOccurrencesQuery,
  ): Promise<RecurringOccurrenceListResponse> {
    const rule = await this.prisma.recurringTransaction.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!rule) throw notFound();

    const where: Prisma.RecurringOccurrenceWhereInput = {
      userId,
      recurringRuleId: id,
    };
    const [total, rows] = await Promise.all([
      this.prisma.recurringOccurrence.count({ where }),
      this.prisma.recurringOccurrence.findMany({
        where,
        include: { transaction: true },
        orderBy: [
          { occurrenceDate: 'desc' },
          { generatedAt: 'desc' },
          { id: 'desc' },
        ],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    const data: RecurringOccurrenceDto[] = rows.map((row) => ({
      occurrenceDate: formatDateOnly(row.occurrenceDate) ?? '',
      transactionId: row.transactionId,
      generatedAt: row.generatedAt.toISOString(),
      transactionSummary: row.transaction
        ? {
            id: row.transaction.id,
            type: row.transaction.type,
            amount: centsToMoney(toCents(row.transaction.amount)),
            transactionDate: formatDateOnly(row.transaction.transactionDate) ?? '',
            description: row.transaction.description,
            accountId: row.transaction.accountId,
            categoryId: row.transaction.categoryId,
            deletedAt: row.transaction.deletedAt
              ? row.transaction.deletedAt.toISOString()
              : null,
          }
        : null,
    }));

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
}
