import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { toCents } from './money';

type LedgerDb = Pick<Prisma.TransactionClient, 'transaction'>;

export interface AccountMovements {
  income: bigint;
  refunds: bigint;
  expenses: bigint;
}

export function emptyMovements(): AccountMovements {
  return { income: 0n, refunds: 0n, expenses: 0n };
}

export function movementDelta(movements: AccountMovements): bigint {
  return movements.income + movements.refunds - movements.expenses;
}

export function balanceOfAccount(
  openingBalance: Prisma.Decimal | string,
  movements: AccountMovements,
): bigint {
  return toCents(openingBalance) + movementDelta(movements);
}

/** Computes account movements and balances from the user's private ledger. */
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
    const grouped = await db.transaction.groupBy({
      by: ['accountId', 'type'],
      where: {
        userId,
        deletedAt: null,
        ...(accountIds ? { accountId: { in: accountIds } } : {}),
      },
      _sum: { amount: true },
    });
    for (const row of grouped) {
      const current = map.get(row.accountId) ?? emptyMovements();
      const amount = toCents(row._sum.amount);
      if (row.type === 'INCOME') current.income += amount;
      else if (row.type === 'REFUND') current.refunds += amount;
      else current.expenses += amount;
      map.set(row.accountId, current);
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
