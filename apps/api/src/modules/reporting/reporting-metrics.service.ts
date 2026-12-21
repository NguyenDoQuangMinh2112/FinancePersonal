import { Injectable } from '@nestjs/common';
import { notFound } from '../../common/api-error';
import { formatDateOnly } from '../../common/date';
import { monthsInclusive, roundHalfUpDiv } from '../../common/finance';
import { toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

/** Shared annual-goal / planned-savings calculations used by dashboard and reports. */
@Injectable()
export class ReportingMetricsService {
  constructor(private readonly prisma: PrismaService) {}

  async timezoneFor(userId: string): Promise<string> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { timezone: true },
    });
    if (!user) throw notFound();
    return user.timezone;
  }

  /**
   * Planned savings per month (index 0 = January) for a calendar year.
   * Sum of effective monthly allocations of non-deleted ACTIVE AMOUNT goals
   * whose `[startDate, deadline]` range overlaps the month (PRD D10 / F9).
   */
  async plannedSavingsByMonth(userId: string, year: number): Promise<bigint[]> {
    const goals = await this.prisma.annualGoal.findMany({
      where: {
        userId,
        deletedAt: null,
        metric: 'AMOUNT',
        status: 'ACTIVE',
      },
      select: {
        targetAmount: true,
        monthlyAllocationAmount: true,
        startDate: true,
        deadline: true,
      },
    });

    const months = Array.from({ length: 12 }, () => 0n);
    const yearPrefix = `${year.toString().padStart(4, '0')}-`;
    for (const goal of goals) {
      const startDate = formatDateOnly(goal.startDate);
      const deadline = formatDateOnly(goal.deadline);
      if (!startDate || !deadline) continue;
      const targetCents = toCents(goal.targetAmount);
      if (targetCents <= 0n) continue;
      const allocation =
        goal.monthlyAllocationAmount !== null
          ? toCents(goal.monthlyAllocationAmount)
          : roundHalfUpDiv(targetCents, BigInt(monthsInclusive(startDate, deadline)));

      const firstMonthKey = startDate.slice(0, 7);
      const lastMonthKey = deadline.slice(0, 7);
      for (let index = 0; index < 12; index += 1) {
        const key = `${yearPrefix}${(index + 1).toString().padStart(2, '0')}`;
        if (key < firstMonthKey || key > lastMonthKey) continue;
        months[index] = (months[index] ?? 0n) + allocation;
      }
    }
    return months;
  }

  async plannedSavingsForMonth(userId: string, year: number, month: number): Promise<bigint> {
    const months = await this.plannedSavingsByMonth(userId, year);
    return months[month - 1] ?? 0n;
  }

  /** F11: sum of targetAmount for AMOUNT goals in `planYear` with status ACTIVE or ACHIEVED. */
  async annualSavingsTarget(userId: string, year: number): Promise<bigint> {
    const goals = await this.prisma.annualGoal.findMany({
      where: {
        userId,
        deletedAt: null,
        planYear: year,
        metric: 'AMOUNT',
        status: { in: ['ACTIVE', 'ACHIEVED'] },
      },
      select: { targetAmount: true },
    });
    let total = 0n;
    for (const goal of goals) total += toCents(goal.targetAmount);
    return total;
  }
}
