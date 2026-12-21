import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { toCents } from './money';

type LedgerDb = Pick<Prisma.TransactionClient, 'transaction' | 'transfer'>;

export interface AccountMovements {
  income: bigint;
  refunds: bigint;
  expenses: bigint;
  transfersIn: bigint;
  transfersOut: bigint;
}

export function emptyMovements(): AccountMovements {
  return { income: 0n, refunds: 0n, expenses: 0n, transfersIn: 0n, transfersOut: 0n };
}

export function movementDelta(movements: AccountMovements): bigint {
  return (
    movements.income +
    movements.refunds -
    movements.expenses +
    movements.transfersIn -
    movements.transfersOut
  );
}

export function balanceOfAccount(
  openingBalance: Prisma.Decimal | string,
  movements: AccountMovements,
): bigint {
  return toCents(openingBalance) + movementDelta(movements);
}

/** Computes account movements and balances from the user's private ledger and transfers. */
@Injectable()
export class AccountBalanceService {
  constructor(private readonly prisma: PrismaService) {}

  async movementsByAccount(
    userId: string,
    accountIds?: string[],
    db: LedgerDb = this.prisma,
  ): Promise<Map<string, AccountMovements>> {
    const map = new Map<string, AccountMovements>();
    for (const id of accountIds ?? []) map.set(id, emptyMovements());
    const accountFilter = accountIds ? { in: accountIds } : undefined;

    const [grouped, transfersOut, transfersIn] = await Promise.all([
      db.transaction.groupBy({
        by: ['accountId', 'type'],
        where: {
          userId,
          deletedAt: null,
          ...(accountFilter ? { accountId: accountFilter } : {}),
        },
        _sum: { amount: true },
      }),
      db.transfer.groupBy({
        by: ['fromAccountId'],
        where: {
          userId,
          deletedAt: null,
          ...(accountFilter ? { fromAccountId: accountFilter } : {}),
        },
        _sum: { amount: true },
      }),
      db.transfer.groupBy({
        by: ['toAccountId'],
        where: {
          userId,
          deletedAt: null,
          ...(accountFilter ? { toAccountId: accountFilter } : {}),
        },
        _sum: { amount: true },
      }),
    ]);

    for (const row of grouped) {
      const current = map.get(row.accountId) ?? emptyMovements();
      const amount = toCents(row._sum.amount);
      if (row.type === 'INCOME') current.income += amount;
      else if (row.type === 'REFUND') current.refunds += amount;
      else current.expenses += amount;
      map.set(row.accountId, current);
    }
    for (const row of transfersOut) {
      const current = map.get(row.fromAccountId) ?? emptyMovements();
      current.transfersOut += toCents(row._sum.amount);
      map.set(row.fromAccountId, current);
    }
    for (const row of transfersIn) {
      const current = map.get(row.toAccountId) ?? emptyMovements();
      current.transfersIn += toCents(row._sum.amount);
      map.set(row.toAccountId, current);
    }
    return map;
  }

  async movementsForAccount(
    userId: string,
    accountId: string,
    db: LedgerDb = this.prisma,
  ): Promise<AccountMovements> {
    const map = await this.movementsByAccount(userId, [accountId], db);
    return map.get(accountId) ?? emptyMovements();
  }

  /** Account balance in BigInt cents after applying the given ledger movements. */
  async balanceCentsForAccount(
    userId: string,
    account: { id: string; openingBalance: Prisma.Decimal },
    db: LedgerDb = this.prisma,
  ): Promise<bigint> {
    const movements = await this.movementsForAccount(userId, account.id, db);
    return balanceOfAccount(account.openingBalance, movements);
  }
}
