import {
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ActivityService } from '../../common/activity.service';
import {
  addDaysToDateOnly,
  dateOnlyToUtc,
  formatDateOnly,
  todayInTimeZone,
} from '../../common/date';
import { centsToMoney, toCents } from '../../common/money';
import {
  firstOccurrenceOnOrAfter,
  occurrenceDateAt,
  occurrenceIndexFor,
} from '../../domain/dates/recurring';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationEngineService } from '../notifications/notification-engine.service';

const MAX_OCCURRENCES_PER_RUN = 60;
const HOUR_MS = 60 * 60 * 1000;

type RuleWithRelations = Prisma.RecurringTransactionGetPayload<{
  include: { user: { select: { timezone: true } }; category: true; account: true };
}>;

export interface RecurringGenerationResult {
  generated: number;
  rulesProcessed: number;
}

/**
 * Materialises due recurring rules into ordinary ledger transactions
 * (docs/API_SPECIFICATION.md §11, SYSTEM_ARCHITECTURE.md §8.5).
 */
@Injectable()
export class RecurringSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RecurringSchedulerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly config: ConfigService,
    @Optional() private readonly notifications?: NotificationEngineService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      void this.runDueGeneration().catch((error: unknown) => {
        this.logger.error(
          `Recurring scheduler run failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      });
    }, HOUR_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Alias kept for convenience in tests/tools. */
  runNow(now?: Date): Promise<RecurringGenerationResult> {
    return this.runDueGeneration(now);
  }

  /** Alias kept for convenience in tests/tools. */
  generateDue(now?: Date): Promise<RecurringGenerationResult> {
    return this.runDueGeneration(now);
  }

  /**
   * Generates all due occurrences for active rules. Safe to call repeatedly:
   * unique `(ruleId, occurrenceDate)` rows and row locks prevent duplicates.
   */
  async runDueGeneration(now = new Date()): Promise<RecurringGenerationResult> {
    const utcToday = todayInTimeZone('UTC', now);
    // User-local today can be up to one calendar day ahead of UTC.
    const upperBound = dateOnlyToUtc(addDaysToDateOnly(utcToday, 1));
    const rules = await this.prisma.recurringTransaction.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        nextOccurrenceDate: { lte: upperBound },
      },
      select: { id: true, userId: true, user: { select: { timezone: true } } },
      orderBy: [{ nextOccurrenceDate: 'asc' }, { id: 'asc' }],
    });

    let generated = 0;
    let rulesProcessed = 0;
    for (const rule of rules) {
      try {
        const count = await this.processRule(rule.id, now);
        rulesProcessed += 1;
        generated += count;
        if (count > 0) {
          // Budget thresholds for the user's current month (evaluation never throws).
          await this.notifications?.evaluateBudgetsForTransactionDate(
            rule.userId,
            dateOnlyToUtc(todayInTimeZone(rule.user.timezone, now)),
          );
        }
      } catch (error) {
        this.logger.error(
          `Recurring rule ${rule.id} generation failed: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }
    return { generated, rulesProcessed };
  }

  private async processRule(ruleId: string, now: Date): Promise<number> {
    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM recurring_transactions
          WHERE id = ${ruleId}::uuid
            AND deleted_at IS NULL
            AND is_active = true
          FOR UPDATE SKIP LOCKED
        `;
        if (locked.length === 0) return 0;

        const rule: RuleWithRelations | null = await tx.recurringTransaction.findUnique({
          where: { id: ruleId },
          include: {
            user: { select: { timezone: true } },
            category: true,
            account: true,
          },
        });
        if (!rule || rule.deletedAt || !rule.isActive) return 0;

        const localToday = todayInTimeZone(rule.user.timezone, now);
        const anchor = formatDateOnly(rule.startDate);
        const nextDate = formatDateOnly(rule.nextOccurrenceDate);
        const endDate = formatDateOnly(rule.endDate);
        if (!anchor || !nextDate) return 0;
        if (nextDate > localToday) return 0;

        // Rule outlived its end date without being deactivated yet.
        if (endDate && nextDate > endDate) {
          await tx.recurringTransaction.update({
            where: { id: rule.id },
            data: { isActive: false },
          });
          return 0;
        }

        let startIndex = occurrenceIndexFor(anchor, rule.frequency, rule.interval, nextDate);
        if (startIndex === null) {
          // Repair inconsistent state: advance to the first schedule date >= stored next date.
          startIndex = firstOccurrenceOnOrAfter(
            anchor,
            rule.frequency,
            rule.interval,
            nextDate,
          ).index;
        }

        const dueDates: string[] = [];
        let cursor = startIndex;
        while (dueDates.length < MAX_OCCURRENCES_PER_RUN) {
          const date = occurrenceDateAt(anchor, rule.frequency, rule.interval, cursor);
          if (date > localToday) break;
          if (endDate && date > endDate) break;
          dueDates.push(date);
          cursor += 1;
        }
        if (dueDates.length === 0) return 0;

        const existing = await tx.recurringOccurrence.findMany({
          where: {
            recurringRuleId: rule.id,
            occurrenceDate: { in: dueDates.map(dateOnlyToUtc) },
          },
          select: { occurrenceDate: true },
        });
        const existingDates = new Set(
          existing.map((row) => formatDateOnly(row.occurrenceDate)).filter(Boolean),
        );

        let generated = 0;
        for (const date of dueDates) {
          if (existingDates.has(date)) continue;
          const transactionId = randomUUID();
          await tx.transaction.create({
            data: {
              id: transactionId,
              userId: rule.userId,
              accountId: rule.accountId,
              categoryId: rule.categoryId,
              type: rule.type,
              amount: rule.amount,
              currency: 'VND',
              transactionDate: dateOnlyToUtc(date),
              description: rule.description,
              notes: rule.notes,
            },
          });
          await tx.recurringOccurrence.create({
            data: {
              id: randomUUID(),
              userId: rule.userId,
              recurringRuleId: rule.id,
              occurrenceDate: dateOnlyToUtc(date),
              transactionId,
              generatedAt: now,
            },
          });
          await this.activity.log(tx, {
            userId: rule.userId,
            actorUserId: null,
            action: 'recurring.generated',
            entityType: 'transaction',
            entityId: transactionId,
            summary: `Generated recurring ${
              rule.type === 'EXPENSE' ? 'expense' : 'income'
            }: ${rule.description}`,
            metadata: {
              recurringRuleId: rule.id,
              occurrenceDate: date,
              amount: centsToMoney(toCents(rule.amount)),
              description: rule.description,
              categoryName: rule.category.name,
              accountName: rule.account.name,
            },
          });
          generated += 1;
        }

        const followingDate = occurrenceDateAt(
          anchor,
          rule.frequency,
          rule.interval,
          startIndex + dueDates.length,
        );
        const ended = Boolean(endDate && followingDate > endDate);
        await tx.recurringTransaction.update({
          where: { id: rule.id },
          data: {
            nextOccurrenceDate: dateOnlyToUtc(followingDate),
            ...(ended ? { isActive: false } : {}),
          },
        });
        return generated;
      },
      { timeout: 20_000 },
    );
  }
}
