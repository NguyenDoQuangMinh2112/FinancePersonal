import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { DailyBudgetConfigDto, UpsertDailyBudgetConfigInput } from '@finmate/contracts';
import { formatDateOnly, dateOnlyToUtc } from '../../common/date';
import { decimalToMoneyRequired } from '../../common/money';
import { validationError } from '../../common/api-error';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

@Injectable()
export class DailyBudgetService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<DailyBudgetConfigDto | null> {
    const config = await this.prisma.dailyBudgetConfig.findUnique({ where: { userId } });
    return config ? this.toDto(config) : null;
  }

  async upsert(userId: string, input: UpsertDailyBudgetConfigInput): Promise<DailyBudgetConfigDto> {
    if (input.includedCategoryIds.length > 0) {
      const owned = await this.prisma.category.count({
        where: { id: { in: input.includedCategoryIds }, userId, kind: 'EXPENSE' },
      });
      if (owned !== input.includedCategoryIds.length) {
        throw validationError(
          'includedCategoryIds',
          'All included categories must be your own active expense categories.',
        );
      }
    }

    const data = {
      enabled: input.enabled,
      totalAmount: input.totalAmount,
      startDate: dateOnlyToUtc(input.startDate),
      days: input.days,
      includedCategoryIds: input.includedCategoryIds,
    };

    const config = await this.prisma.dailyBudgetConfig.upsert({
      where: { userId },
      create: { id: randomUUID(), userId, ...data },
      update: data,
    });
    return this.toDto(config);
  }

  private toDto(config: {
    enabled: boolean;
    totalAmount: Parameters<typeof decimalToMoneyRequired>[0];
    startDate: Date;
    days: number;
    includedCategoryIds: string[];
    updatedAt: Date;
  }): DailyBudgetConfigDto {
    return {
      enabled: config.enabled,
      totalAmount: decimalToMoneyRequired(config.totalAmount),
      startDate: formatDateOnly(config.startDate) as string,
      days: config.days,
      includedCategoryIds: config.includedCategoryIds,
      updatedAt: config.updatedAt.toISOString(),
    };
  }
}
