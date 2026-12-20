import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Account, Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  type AccountActivityItemDto,
  type AccountActivityQuery,
  type AccountActivityResponse,
  type AccountDetailDto,
  type AccountDto,
  type AccountListQuery,
  type AccountListResponse,
  type CreateAccountInput,
  type UpdateAccountInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import {
  AccountBalanceService,
  balanceOfAccount,
  emptyMovements,
  type AccountMovements,
} from '../../common/account-balance.service';
import { conflict, notFound } from '../../common/api-error';
import { formatDateOnly } from '../../common/date';
import { centsToMoney, decimalToMoneyRequired, toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export function toAccountDto(account: Account, balanceCents: bigint): AccountDto {
  return {
    id: account.id,
    name: account.name,
    type: account.type,
    openingBalance: decimalToMoneyRequired(account.openingBalance),
    currency: 'VND',
    balance: centsToMoney(balanceCents),
    color: account.color,
    icon: account.icon,
    notes: account.notes,
    isArchived: account.isArchived,
    archivedAt: account.archivedAt ? account.archivedAt.toISOString() : null,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balances: AccountBalanceService,
    private readonly activity: ActivityService,
  ) {}

  async list(userId: string, query: AccountListQuery): Promise<AccountListResponse> {
    const where: Prisma.AccountWhereInput = { userId };
    if (query.type) where.type = query.type;
    if (!query.includeArchived) where.isArchived = false;

    const [accounts, movementMap, summaryAccounts] = await Promise.all([
      this.prisma.account.findMany({ where, orderBy: [{ createdAt: 'asc' }, { name: 'asc' }] }),
      this.balances.movementsByAccount(userId),
      this.prisma.account.findMany({ where: { userId, isArchived: false } }),
    ]);

    const data = accounts.map((account) => {
      const movements = movementMap.get(account.id);
      const balance = balanceOfAccount(account.openingBalance, movements ?? emptyMovements());
      return toAccountDto(account, balance);
    });

    let total = 0n;
    let liquid = 0n;
    for (const account of summaryAccounts) {
      const balance = balanceOfAccount(
        account.openingBalance,
        movementMap.get(account.id) ?? emptyMovements(),
      );
      total += balance;
      if (account.type !== 'SAVINGS') liquid += balance;
    }

    return {
      data,
      summary: { totalBalance: centsToMoney(total), liquidBalance: centsToMoney(liquid) },
    };
  }

  async create(userId: string, input: CreateAccountInput): Promise<AccountDto> {
    const created = await this.prisma.account.create({
      data: {
        id: randomUUID(),
        userId,
        name: input.name,
        type: input.type,
        openingBalance: input.openingBalance,
        currency: 'VND',
        color: input.color ?? null,
        icon: input.icon ?? null,
        notes: input.notes ?? null,
      },
    });
    await this.activity.logDirect({
      userId,
      action: 'account.created',
      entityType: 'account',
      entityId: created.id,
      summary: `Created account ${created.name}`,
    });
    return toAccountDto(created, toCents(created.openingBalance));
  }

  async get(userId: string, id: string): Promise<AccountDetailDto> {
    const account = await this.prisma.account.findFirst({ where: { id, userId } });
    if (!account) throw notFound();
    const movements = await this.balances.movementsForAccount(userId, id);
    const activityCount = await this.prisma.transaction.count({
      where: { userId, accountId: id, deletedAt: null },
    });
    return this.toDetail(account, movements, activityCount);
  }

  async update(userId: string, id: string, input: UpdateAccountInput): Promise<AccountDto> {
    const existing = await this.prisma.account.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();

    const data: Prisma.AccountUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.color !== undefined) data.color = input.color;
    if (input.icon !== undefined) data.icon = input.icon;
    if (input.notes !== undefined) data.notes = input.notes;
    if (input.openingBalance !== undefined) data.openingBalance = input.openingBalance;
    if (input.isArchived !== undefined) {
      data.isArchived = input.isArchived;
      data.archivedAt = input.isArchived ? (existing.archivedAt ?? new Date()) : null;
    }

    const updated = await this.prisma.account.update({ where: { id, userId }, data });
    const movements = await this.balances.movementsForAccount(userId, id);
    return toAccountDto(updated, balanceOfAccount(updated.openingBalance, movements));
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.account.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();
    const references = await this.prisma.transaction.count({ where: { userId, accountId: id } });
    if (references > 0) {
      throw conflict(
        API_ERROR_CODES.ACCOUNT_HAS_ACTIVITY,
        'Account has ledger activity; archive it instead.',
      );
    }
    await this.prisma.account.delete({ where: { id, userId } });
    await this.activity.logDirect({
      userId,
      action: 'account.deleted',
      entityType: 'account',
      entityId: id,
      summary: `Deleted account ${existing.name}`,
    });
  }

  async activityList(
    userId: string,
    id: string,
    query: AccountActivityQuery,
  ): Promise<AccountActivityResponse> {
    const account = await this.prisma.account.findFirst({ where: { id, userId } });
    if (!account) throw notFound();

    const transactions = await this.prisma.transaction.findMany({
      where: { userId, accountId: id, deletedAt: null },
      orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      include: { category: true },
    });

    let running = toCents(account.openingBalance);
    const allItems: AccountActivityItemDto[] = [];
    for (const transaction of transactions) {
      const cents = toCents(transaction.amount);
      const direction = transaction.type === 'EXPENSE' ? 'OUT' : 'IN';
      running = direction === 'IN' ? running + cents : running - cents;
      allItems.push({
        kind: 'TRANSACTION',
        id: transaction.id,
        businessDate: formatDateOnly(transaction.transactionDate) ?? '',
        subtype: transaction.type,
        amount: centsToMoney(cents),
        direction,
        description: transaction.description,
        category: {
          id: transaction.category.id,
          name: transaction.category.name,
          icon: transaction.category.icon,
          color: transaction.category.color,
        },
        transfer: null,
        counterpartyAccount: null,
        counterpartyName: null,
        runningBalance: centsToMoney(running),
        createdAt: transaction.createdAt.toISOString(),
      });
    }

    const filtered = allItems.filter((item) => {
      if (query.from && item.businessDate < query.from) return false;
      if (query.to && item.businessDate > query.to) return false;
      return true;
    });
    const total = filtered.length;
    const totalPages = Math.ceil(total / query.pageSize);
    const start = (query.page - 1) * query.pageSize;
    return {
      data: filtered.slice(start, start + query.pageSize),
      meta: { page: query.page, pageSize: query.pageSize, total, totalPages },
    };
  }

  private toDetail(
    account: Account,
    movements: AccountMovements,
    activityCount: number,
  ): AccountDetailDto {
    const base = toAccountDto(account, balanceOfAccount(account.openingBalance, movements));
    return {
      ...base,
      composition: {
        openingBalance: base.openingBalance,
        income: centsToMoney(movements.income),
        refunds: centsToMoney(movements.refunds),
        expenses: centsToMoney(movements.expenses),
        transfersIn: '0.00',
        transfersOut: '0.00',
        currentBalance: base.balance,
      },
      activityCount,
    };
  }
}
