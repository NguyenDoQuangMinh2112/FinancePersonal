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
    const transferCount = await this.prisma.transfer.count({
      where: { userId, deletedAt: null, OR: [{ fromAccountId: id }, { toAccountId: id }] },
    });
    return this.toDetail(account, movements, activityCount + transferCount);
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
    const [transactionRefs, transferRefs, recurringRefs, savingsGoalRefs] = await Promise.all([
      this.prisma.transaction.count({ where: { userId, accountId: id } }),
      this.prisma.transfer.count({
        where: {
          userId,
          OR: [{ fromAccountId: id }, { toAccountId: id }],
        },
      }),
      this.prisma.recurringTransaction.count({ where: { userId, accountId: id } }),
      this.prisma.savingsGoal.count({ where: { userId, accountId: id } }),
    ]);
    if (transactionRefs + transferRefs + recurringRefs + savingsGoalRefs > 0) {
      throw conflict(
        API_ERROR_CODES.ACCOUNT_HAS_ACTIVITY,
        'Account is referenced by ledger or planning data; archive it instead.',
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

    const [transactions, transfers] = await Promise.all([
      this.prisma.transaction.findMany({
        where: { userId, accountId: id, deletedAt: null },
        include: { category: true },
      }),
      this.prisma.transfer.findMany({
        where: {
          userId,
          deletedAt: null,
          OR: [{ fromAccountId: id }, { toAccountId: id }],
        },
        include: { fromAccount: true, toAccount: true },
      }),
    ]);

    type SortableRow = {
      businessDate: string;
      createdAt: Date;
      id: string;
      build: (running: bigint) => AccountActivityItemDto;
      delta: (cents: bigint) => bigint;
    };
    const rows: SortableRow[] = [];
    for (const transaction of transactions) {
      const cents = toCents(transaction.amount);
      const direction = transaction.type === 'EXPENSE' ? 'OUT' : 'IN';
      rows.push({
        businessDate: formatDateOnly(transaction.transactionDate) ?? '',
        createdAt: transaction.createdAt,
        id: transaction.id,
        delta: (running) => (direction === 'IN' ? running + cents : running - cents),
        build: (running) => ({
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
        }),
      });
    }
    for (const transfer of transfers) {
      const cents = toCents(transfer.amount);
      const isIncoming = transfer.toAccountId === id;
      const direction = isIncoming ? 'IN' : 'OUT';
      const counterparty = isIncoming ? transfer.fromAccount : transfer.toAccount;
      rows.push({
        businessDate: formatDateOnly(transfer.transferDate) ?? '',
        createdAt: transfer.createdAt,
        id: transfer.id,
        delta: (running) => (isIncoming ? running + cents : running - cents),
        build: (running) => ({
          kind: 'TRANSFER',
          id: transfer.id,
          businessDate: formatDateOnly(transfer.transferDate) ?? '',
          subtype: transfer.purpose,
          amount: centsToMoney(cents),
          direction,
          description:
            transfer.description ??
            (isIncoming
              ? `Chuyển từ ${transfer.fromAccount.name}`
              : `Chuyển đến ${transfer.toAccount.name}`),
          category: null,
          transfer: null,
          counterpartyAccount: {
            id: counterparty.id,
            name: counterparty.name,
            type: counterparty.type,
          },
          counterpartyName: counterparty.name,
          runningBalance: centsToMoney(running),
          createdAt: transfer.createdAt.toISOString(),
        }),
      });
    }
    rows.sort((a, b) => {
      if (a.businessDate !== b.businessDate) return a.businessDate < b.businessDate ? -1 : 1;
      const created = a.createdAt.getTime() - b.createdAt.getTime();
      if (created !== 0) return created;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    let running = toCents(account.openingBalance);
    const allItems: AccountActivityItemDto[] = [];
    for (const row of rows) {
      running = row.delta(running);
      allItems.push(row.build(running));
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
        transfersIn: centsToMoney(movements.transfersIn),
        transfersOut: centsToMoney(movements.transfersOut),
        currentBalance: base.balance,
      },
      activityCount,
    };
  }
}
