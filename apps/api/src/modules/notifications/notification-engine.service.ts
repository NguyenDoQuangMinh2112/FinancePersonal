import { randomUUID } from 'node:crypto';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Notification, type NotificationDelivery } from '@prisma/client';
import {
  type ExternalNotificationType,
  type MiloMood,
  type NotificationChannel,
  type NotificationDeliveryErrorCode,
  type NotificationType,
} from '@finmate/contracts';
import {
  addDaysToDateOnly,
  dateOnlyToUtc,
  formatDateOnly,
  isInQuietHours,
  localDateOf,
  localTimeOf,
  monthDateBounds,
  todayInTimeZone,
} from '../../common/date';
import { percentOneDecimal, toCents } from '../../common/money';
import type { AppEnv } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { renderDigestEmailForNotification } from '../email-digest/email-digest-template';
import {
  TEST_NOTIFICATION_COPY,
  channelAvailability,
  externalCopyFor,
  externalTypeForNotification,
  notificationAvailability,
  renderNotificationEmail,
  type NotificationAvailability,
} from './notification-config';
import {
  NotificationProvidersService,
  type ProviderResult,
} from './notification-providers.service';

export interface EffectiveNotificationPreferences {
  webPushEnabled: boolean;
  emailEnabled: boolean;
  zaloEnabled: boolean;
  webPushTypes: ExternalNotificationType[];
  emailTypes: ExternalNotificationType[];
  zaloTypes: ExternalNotificationType[];
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  zaloUserId: string | null;
  zaloDisplayName: string | null;
  zaloLinkedAt: Date | null;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: EffectiveNotificationPreferences = {
  webPushEnabled: false,
  emailEnabled: false,
  zaloEnabled: false,
  webPushTypes: [],
  emailTypes: [],
  zaloTypes: [],
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  zaloUserId: null,
  zaloDisplayName: null,
  zaloLinkedAt: null,
};

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  /** Milo mascot mood shown next to the notification (defaults to `happy`). */
  miloMood?: MiloMood;
  linkPath?: string | null;
  dedupeKey?: string | null;
  now?: Date;
  /** Override fan-out (SYSTEM notifications never auto-fan-out). */
  fanOut?: boolean;
}

export interface CreateNotificationResult {
  notification: Notification;
  created: boolean;
}

export interface ScheduledJobSummary {
  eventReminders: number;
  upcomingEvents: number;
  savingsMilestones: number;
  shoppingDue: number;
  goalDeadlines: number;
  retriedDeliveries: number;
  cleanedNotifications: number;
  cleanedZaloStates: number;
  expiredDrafts: number;
  purgedDrafts: number;
  /** Milo memories past the end date the user gave them. */
  purgedMemories: number;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const NOTIFICATION_RETENTION_DAYS = 60;
const EVENT_DRAFT_PURGE_DAYS = 30;
const GOAL_DEADLINE_WINDOW_DAYS = 3;
// Dedupe rows live as long as notifications (60 days); 2 days of margin covers timezone offsets.
const DEDUPE_SAFE_WINDOW_DAYS = NOTIFICATION_RETENTION_DAYS - 2;
const EVENT_REMINDER_LOOKAHEAD_MS = 7 * DAY_MS + 5 * 60 * 1000;

const EXTERNAL_TYPE_VALUES: ReadonlySet<string> = new Set([
  'EVENT_REMINDER',
  'BUDGET_THRESHOLD',
  'SHOPPING_DUE',
  'GOAL_DEADLINE',
]);

function parseExternalTypes(
  value: Prisma.JsonValue | null | undefined,
): ExternalNotificationType[] {
  if (!Array.isArray(value)) return [];
  const unique: ExternalNotificationType[] = [];
  for (const item of value) {
    if (typeof item === 'string' && EXTERNAL_TYPE_VALUES.has(item)) {
      const typed = item as ExternalNotificationType;
      if (!unique.includes(typed)) unique.push(typed);
    }
  }
  return unique;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function formatVnd(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  const whole = absolute / 100n;
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}${grouped} ₫`;
}

function nonRetryable(errorCode: NotificationDeliveryErrorCode | undefined): boolean {
  return (
    errorCode === 'SUBSCRIPTION_GONE' ||
    errorCode === 'PROVIDER_REJECTED' ||
    errorCode === 'NO_SUBSCRIPTION' ||
    errorCode === 'ZALO_NOT_LINKED' ||
    errorCode === 'CHANNEL_DISABLED' ||
    errorCode === 'NO_EMAIL_PROVIDER'
  );
}

function skippedError(errorCode: NotificationDeliveryErrorCode | undefined): boolean {
  return (
    errorCode === 'NO_SUBSCRIPTION' ||
    errorCode === 'ZALO_NOT_LINKED' ||
    errorCode === 'CHANNEL_DISABLED'
  );
}

function retryDelayMs(attemptCount: number): number {
  if (attemptCount <= 0) return 0;
  if (attemptCount === 1) return 60_000;
  if (attemptCount === 2) return 5 * 60_000;
  return 15 * 60_000;
}

/**
 * Deterministic D14 notification engine: persists the in-app row first, then
 * fans out optional D21 external deliveries honoring server flags, user
 * preferences, quiet hours and idempotency. External copy is always generic.
 */
@Injectable()
export class NotificationEngineService {
  private readonly logger = new Logger(NotificationEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
    @Optional() private readonly providers?: NotificationProvidersService,
  ) {}

  getAvailability(): NotificationAvailability {
    return notificationAvailability(this.config);
  }

  /** Scheduler tick: SCHEDULER_INTERVAL_MINUTES (default 5). Event reminders look back one tick. */
  schedulerIntervalMs(): number {
    return (this.config.get('SCHEDULER_INTERVAL_MINUTES', { infer: true }) ?? 5) * 60_000;
  }

  async loadPreferences(userId: string): Promise<EffectiveNotificationPreferences> {
    const row = await this.prisma.notificationPreference.findUnique({ where: { userId } });
    if (!row) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
    return {
      webPushEnabled: row.webPushEnabled,
      emailEnabled: row.emailEnabled,
      zaloEnabled: row.zaloEnabled,
      webPushTypes: parseExternalTypes(row.webPushTypes),
      emailTypes: parseExternalTypes(row.emailTypes),
      zaloTypes: parseExternalTypes(row.zaloTypes),
      quietHoursEnabled: row.quietHoursEnabled,
      quietHoursStart: row.quietHoursStart,
      quietHoursEnd: row.quietHoursEnd,
      zaloUserId: row.zaloUserId,
      zaloDisplayName: row.zaloDisplayName,
      zaloLinkedAt: row.zaloLinkedAt,
    };
  }

  async createNotification(input: CreateNotificationInput): Promise<CreateNotificationResult> {
    const now = input.now ?? new Date();
    const data = {
      id: randomUUID(),
      userId: input.userId,
      type: input.type,
      title: input.title.slice(0, 160),
      body: input.body.slice(0, 500),
      miloMood: input.miloMood ?? 'happy',
      linkPath: input.linkPath ? input.linkPath.slice(0, 200) : null,
      dedupeKey: input.dedupeKey ? input.dedupeKey.slice(0, 200) : null,
      createdAt: now,
    };

    let notification: Notification;
    try {
      notification = await this.prisma.notification.create({ data });
    } catch (error) {
      if (isUniqueViolation(error) && input.dedupeKey) {
        const existing = await this.prisma.notification.findFirst({
          where: { userId: input.userId, dedupeKey: input.dedupeKey },
        });
        if (existing) return { notification: existing, created: false };
      }
      throw error;
    }

    const shouldFanOut = input.fanOut ?? input.type !== 'SYSTEM';
    if (shouldFanOut) {
      await this.fanOut(notification, now).catch((error: unknown) => {
        this.logger.warn(
          `Notification fan-out failed for ${notification.id}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      });
    }
    return { notification, created: true };
  }

  private async fanOut(notification: Notification, now: Date): Promise<void> {
    const externalType = externalTypeForNotification(notification.type as NotificationType);
    if (!externalType) return;
    const availability = this.getAvailability();
    const preferences = await this.loadPreferences(notification.userId);
    const user = await this.prisma.user.findUnique({
      where: { id: notification.userId },
      select: { timezone: true },
    });
    const timezone = user?.timezone ?? 'Asia/Ho_Chi_Minh';
    const quiet =
      preferences.quietHoursEnabled &&
      isInQuietHours(
        localTimeOf(now, timezone),
        preferences.quietHoursStart,
        preferences.quietHoursEnd,
      );

    const channels: NotificationChannel[] = ['WEB_PUSH', 'EMAIL', 'ZALO_ZNS'];
    for (const channel of channels) {
      const channelKey =
        channel === 'WEB_PUSH' ? 'webPush' : channel === 'EMAIL' ? 'email' : 'zalo';
      const enabled =
        channelKey === 'webPush'
          ? preferences.webPushEnabled
          : channelKey === 'email'
            ? preferences.emailEnabled
            : preferences.zaloEnabled;
      const types =
        channelKey === 'webPush'
          ? preferences.webPushTypes
          : channelKey === 'email'
            ? preferences.emailTypes
            : preferences.zaloTypes;
      if (!enabled || !channelAvailability(availability, channel)) continue;
      if (!types.includes(externalType)) continue;

      const deliveryId = randomUUID();
      try {
        await this.prisma.notificationDelivery.create({
          data: {
            id: deliveryId,
            notificationId: notification.id,
            userId: notification.userId,
            channel,
            status: quiet ? 'SUPPRESSED_QUIET_HOURS' : 'PENDING',
            lastErrorCode: quiet ? 'QUIET_HOURS' : null,
            createdAt: now,
          },
        });
      } catch (error) {
        // Unique (notificationId, channel) is the final idempotency guard.
        if (isUniqueViolation(error)) continue;
        throw error;
      }
      if (!quiet) {
        void this.dispatchDelivery(deliveryId).catch((error: unknown) => {
          this.logger.warn(
            `Notification dispatch failed for ${deliveryId}: ${
              error instanceof Error ? error.message : 'unknown error'
            }`,
          );
        });
      }
    }
  }

  /**
   * Attempts one delivery row. Safe to call repeatedly and from several workers:
   * only PENDING rows are dispatched, each attempt is claimed atomically before any
   * provider call, and the unique (notificationId, channel) ledger row is never duplicated.
   */
  async dispatchDelivery(
    deliveryId: string,
    options: { testMode?: boolean; now?: Date } = {},
  ): Promise<NotificationDelivery | null> {
    const now = options.now ?? new Date();
    const delivery = await this.prisma.notificationDelivery.findFirst({
      where: { id: deliveryId },
      include: { notification: true },
    });
    if (!delivery || delivery.status !== 'PENDING') return delivery;
    // Bumping attemptCount in the claim makes a concurrent claim of the same attempt match no row.
    const claimed = await this.prisma.notificationDelivery.updateMany({
      where: { id: deliveryId, status: 'PENDING', attemptCount: delivery.attemptCount },
      data: { attemptCount: delivery.attemptCount + 1, lastAttemptAt: now },
    });
    if (claimed.count === 0) return null;

    const notification = delivery.notification;
    const externalType = externalTypeForNotification(notification.type as NotificationType);
    const copy =
      notification.type === 'SYSTEM'
        ? TEST_NOTIFICATION_COPY
        : externalType
          ? externalCopyFor(externalType)
          : { title: 'FinMate', body: 'Bạn có thông báo mới trong FinMate.' };
    const webOrigin = this.config.get('WEB_ORIGIN', { infer: true });
    const linkUrl = new URL(notification.linkPath ?? '/', webOrigin).toString();

    let result: ProviderResult;
    let skipCode: NotificationDeliveryErrorCode | null = null;

    if (delivery.channel === 'WEB_PUSH') {
      const subscriptions = await this.prisma.webPushSubscription.findMany({
        where: { userId: delivery.userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      if (subscriptions.length === 0) {
        skipCode = 'NO_SUBSCRIPTION';
        result = { ok: false, errorCode: 'NO_SUBSCRIPTION', retryable: false };
      } else if (!this.providers) {
        result = { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
      } else {
        result = await this.sendWebPushInOrder(
          this.providers,
          delivery.userId,
          subscriptions,
          { title: copy.title, body: copy.body, url: linkUrl },
          now,
        );
      }
    } else if (delivery.channel === 'EMAIL') {
      const user = await this.prisma.user.findUnique({
        where: { id: delivery.userId },
        select: { email: true },
      });
      if (!user?.email) {
        skipCode = 'NO_EMAIL_PROVIDER';
        result = { ok: false, errorCode: 'NO_EMAIL_PROVIDER', retryable: false };
      } else if (!this.providers) {
        result = { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
      } else {
        const digest =
          notification.type === 'REPORT_DIGEST'
            ? renderDigestEmailForNotification(notification, {
                webOrigin,
                secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
                now,
              })
            : null;
        result = await this.providers.sendEmail(
          user.email,
          digest ??
            renderNotificationEmail(
              copy,
              notification.type === 'SYSTEM' ? 'TEST' : externalType,
              linkUrl,
            ),
        );
      }
    } else {
      const preferences = await this.loadPreferences(delivery.userId);
      if (!preferences.zaloUserId) {
        skipCode = 'ZALO_NOT_LINKED';
        result = { ok: false, errorCode: 'ZALO_NOT_LINKED', retryable: false };
      } else if (!this.providers) {
        result = { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
      } else {
        result = await this.providers.sendZaloZns(preferences.zaloUserId, {
          title: copy.title,
          body: copy.body,
          url: linkUrl,
        });
      }
    }

    return this.recordDeliveryResult(delivery, result, {
      now,
      testMode: options.testMode ?? false,
      skipCode,
    });
  }

  /**
   * API §16.2: subscriptions in (createdAt, id) order, stop at the first one the
   * push service accepts; 404/410 prunes only that subscription. When none accept,
   * a transient failure keeps the delivery retryable.
   */
  private async sendWebPushInOrder(
    providers: NotificationProvidersService,
    userId: string,
    subscriptions: Array<{ id: string; endpoint: string; p256dh: string; auth: string }>,
    payload: { title: string; body: string; url: string },
    now: Date,
  ): Promise<ProviderResult> {
    let last: ProviderResult = { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
    let transient: ProviderResult | null = null;
    for (const subscription of subscriptions) {
      const attempt = await providers.sendWebPush(subscription, payload);
      if (attempt.ok) {
        await this.prisma.webPushSubscription.updateMany({
          where: { id: subscription.id, userId },
          data: { lastUsedAt: now },
        });
        return attempt;
      }
      if (attempt.removeSubscriptionId) {
        await this.prisma.webPushSubscription.deleteMany({
          where: { id: attempt.removeSubscriptionId, userId },
        });
      } else {
        await this.prisma.webPushSubscription.updateMany({
          where: { id: subscription.id, userId },
          data: { lastFailureAt: now },
        });
      }
      if (attempt.retryable) transient = attempt;
      last = attempt;
    }
    return transient ?? last;
  }

  /** `delivery` is the pre-claim snapshot: the claim already persisted attemptCount + 1. */
  private async recordDeliveryResult(
    delivery: NotificationDelivery,
    result: ProviderResult,
    options: {
      now: Date;
      testMode: boolean;
      skipCode: NotificationDeliveryErrorCode | null;
    },
  ): Promise<NotificationDelivery> {
    const { now, testMode, skipCode } = options;
    const nextAttempts = delivery.attemptCount + 1;

    if (result.ok) {
      return this.prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'SENT',
          attemptCount: nextAttempts,
          lastAttemptAt: now,
          sentAt: now,
          lastErrorCode: null,
        },
      });
    }

    const errorCode = skipCode ?? result.errorCode ?? 'PROVIDER_UNAVAILABLE';
    if (skippedError(errorCode)) {
      // A skip is not a provider attempt: undo the claim's attempt bump.
      return this.prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'SKIPPED',
          attemptCount: delivery.attemptCount,
          lastErrorCode: errorCode,
          lastAttemptAt: null,
        },
      });
    }

    const failed =
      testMode ||
      nonRetryable(errorCode) ||
      result.retryable === false ||
      nextAttempts >= delivery.maxAttempts;
    return this.prisma.notificationDelivery.update({
      where: { id: delivery.id },
      data: {
        status: failed ? 'FAILED' : 'PENDING',
        attemptCount: nextAttempts,
        lastAttemptAt: now,
        lastErrorCode: errorCode,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Budget threshold notifications (deduped per item + threshold + month)
  // ---------------------------------------------------------------------------

  /** Hook entry point: never throws, so it can't break the mutation that already committed. */
  async evaluateBudgetsForUserMonth(
    userId: string,
    year: number,
    month: number,
    now = new Date(),
  ): Promise<number> {
    try {
      return await this.evaluateBudgetMonth(userId, year, month, now);
    } catch (error) {
      this.logger.warn(
        `Budget notification evaluation failed for ${userId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return 0;
    }
  }

  /** Hook used by transaction/shopping/event/recurring writes; never throws. */
  async evaluateBudgetsForTransactionDate(
    userId: string,
    transactionDate: Date,
    now = new Date(),
  ): Promise<void> {
    await this.evaluateBudgetsForUserMonth(
      userId,
      transactionDate.getUTCFullYear(),
      transactionDate.getUTCMonth() + 1,
      now,
    );
  }

  private async evaluateBudgetMonth(
    userId: string,
    year: number,
    month: number,
    now: Date,
  ): Promise<number> {
    // Older months may have lost their dedupe rows to the 60-day retention purge; re-evaluating them would re-notify.
    if (Date.UTC(year, month - 1, 1) < now.getTime() - DEDUPE_SAFE_WINDOW_DAYS * DAY_MS) return 0;
    const budget = await this.prisma.budget.findFirst({
      where: { userId, year, month, deletedAt: null },
      include: {
        items: { include: { category: { select: { name: true } } } },
      },
    });
    if (!budget || budget.items.length === 0) return 0;

    const { from, to } = monthDateBounds(year, month);
    const rows = await this.prisma.transaction.groupBy({
      by: ['categoryId', 'type'],
      where: {
        userId,
        deletedAt: null,
        transactionDate: { gte: from, lt: to },
        category: { kind: 'EXPENSE' },
      },
      _sum: { amount: true },
    });
    const actuals = new Map<string, bigint>();
    for (const row of rows) {
      const cents = toCents(row._sum.amount);
      const delta = row.type === 'REFUND' ? -cents : cents;
      actuals.set(row.categoryId, (actuals.get(row.categoryId) ?? 0n) + delta);
    }

    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    let created = 0;
    for (const item of budget.items) {
      const planned = toCents(item.plannedAmount);
      if (planned <= 0n) continue;
      const actual = actuals.get(item.categoryId) ?? 0n;
      const scaled = actual * 100n;
      const near = scaled >= planned * 80n;
      const exceeded = scaled > planned * 100n;
      const pctRaw = percentOneDecimal(actual, planned);
      const pct = pctRaw ? Math.round(Number(pctRaw)) : 0;

      if (near) {
        const result = await this.createNotification({
          userId,
          type: 'BUDGET_NEAR_LIMIT',
          miloMood: 'warning',
          title: `${item.category.name} đã dùng ${pct}% ngân sách`,
          body: `${formatVnd(actual)} / ${formatVnd(planned)} đã sử dụng trong tháng ${month}/${year}.`,
          linkPath: `/budgets?year=${year}&month=${month}`,
          dedupeKey: `budget:${budget.id}:${item.id}:${monthKey}:near`,
          now,
        });
        if (result.created) created += 1;
      }
      if (exceeded) {
        const result = await this.createNotification({
          userId,
          type: 'BUDGET_EXCEEDED',
          miloMood: 'sad',
          title: `${item.category.name} đã vượt ngân sách`,
          body: `${formatVnd(actual)} / ${formatVnd(planned)} đã sử dụng trong tháng ${month}/${year}.`,
          linkPath: `/budgets?year=${year}&month=${month}`,
          dedupeKey: `budget:${budget.id}:${item.id}:${monthKey}:exceeded`,
          now,
        });
        if (result.created) created += 1;
      }
    }
    return created;
  }

  // ---------------------------------------------------------------------------
  // Deterministic scheduled jobs, run once per scheduler tick (see schedulerIntervalMs)
  // ---------------------------------------------------------------------------

  async runScheduledJobs(now = new Date()): Promise<ScheduledJobSummary> {
    const summary: ScheduledJobSummary = {
      eventReminders: 0,
      upcomingEvents: 0,
      savingsMilestones: 0,
      shoppingDue: 0,
      goalDeadlines: 0,
      retriedDeliveries: 0,
      cleanedNotifications: 0,
      cleanedZaloStates: 0,
      expiredDrafts: 0,
      purgedDrafts: 0,
      purgedMemories: 0,
    };
    // Each job is isolated so one failure never starves the others (or the clean-up).
    const step = async <T>(name: string, job: () => Promise<T>): Promise<T | null> => {
      try {
        return await job();
      } catch (error) {
        this.logger.error(
          `Notification job ${name} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        return null;
      }
    };
    summary.eventReminders =
      (await step('event-reminders', () => this.runEventReminders(now))) ?? 0;
    summary.shoppingDue = (await step('shopping-due', () => this.runShoppingDue(now))) ?? 0;
    summary.goalDeadlines = (await step('goal-deadlines', () => this.runGoalDeadlines(now))) ?? 0;
    summary.upcomingEvents =
      (await step('upcoming-events', () => this.runUpcomingEvents(now))) ?? 0;
    summary.savingsMilestones =
      (await step('savings-milestones', () => this.runSavingsMilestones(now))) ?? 0;
    summary.retriedDeliveries =
      (await step('delivery-retries', () => this.runPendingDeliveryRetries(now))) ?? 0;
    const cleanup = await step('cleanup', () => this.runCleanup(now));
    if (cleanup) Object.assign(summary, cleanup);
    return summary;
  }

  private async runEventReminders(now: Date): Promise<number> {
    const events = await this.prisma.event.findMany({
      where: {
        deletedAt: null,
        reminderMinutesBefore: { not: null },
        status: { notIn: ['CANCELLED', 'COMPLETED'] },
        startAt: {
          // One tick of look-back, so an at-start ("Khi bắt đầu") reminder still fires.
          gt: new Date(now.getTime() - this.schedulerIntervalMs()),
          lte: new Date(now.getTime() + EVENT_REMINDER_LOOKAHEAD_MS),
        },
      },
      select: {
        id: true,
        userId: true,
        title: true,
        category: true,
        startAt: true,
        reminderMinutesBefore: true,
      },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    });
    let created = 0;
    for (const event of events) {
      const reminder = event.reminderMinutesBefore;
      if (reminder === null) continue;
      const remindAt = new Date(event.startAt.getTime() - reminder * 60_000);
      if (remindAt.getTime() > now.getTime()) continue;
      const result = await this.createNotification({
        userId: event.userId,
        type: 'EVENT_REMINDER',
        miloMood: eventMood(event.category),
        title: 'Sự kiện sắp tới',
        body: `Sự kiện "${event.title}" sắp diễn ra.`,
        linkPath: `/events/${event.id}`,
        dedupeKey: `event-reminder:${event.id}:${event.startAt.toISOString()}:${reminder}`,
        now,
      });
      if (result.created) created += 1;
    }
    return created;
  }

  private async runShoppingDue(now: Date): Promise<number> {
    const utcToday = todayInTimeZone('UTC', now);
    const upperBound = dateOnlyToUtc(addDaysToDateOnly(utcToday, 1));
    // Items overdue longer than the dedupe window would be re-notified after the retention purge.
    const lowerBound = dateOnlyToUtc(addDaysToDateOnly(utcToday, -DEDUPE_SAFE_WINDOW_DAYS));
    const items = await this.prisma.shoppingItem.findMany({
      where: {
        status: 'PLANNED',
        deletedAt: null,
        plannedPurchaseDate: { gte: lowerBound, lte: upperBound },
      },
      select: {
        id: true,
        userId: true,
        name: true,
        plannedPurchaseDate: true,
        user: { select: { timezone: true } },
      },
      orderBy: [{ plannedPurchaseDate: 'asc' }, { id: 'asc' }],
    });
    let created = 0;
    for (const item of items) {
      const plannedDate = formatDateOnly(item.plannedPurchaseDate);
      if (!plannedDate) continue;
      const today = todayInTimeZone(item.user.timezone, now);
      if (plannedDate > today) continue;
      const result = await this.createNotification({
        userId: item.userId,
        type: 'SHOPPING_DUE',
        miloMood: 'reminder',
        title: 'Mua sắm đến hạn',
        body: `Mục "${item.name}" đã đến ngày mua dự kiến (${plannedDate.split('-').reverse().join('/')}).`,
        linkPath: '/shopping',
        dedupeKey: `shopping-due:${item.id}:${plannedDate}`,
        now,
      });
      if (result.created) created += 1;
    }
    return created;
  }

  private async runGoalDeadlines(now: Date): Promise<number> {
    const utcToday = todayInTimeZone('UTC', now);
    const from = dateOnlyToUtc(addDaysToDateOnly(utcToday, -1));
    const to = dateOnlyToUtc(addDaysToDateOnly(utcToday, GOAL_DEADLINE_WINDOW_DAYS + 2));
    let created = 0;

    const annualGoals = await this.prisma.annualGoal.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        deadline: { gte: from, lte: to },
      },
      select: {
        id: true,
        userId: true,
        title: true,
        deadline: true,
        user: { select: { timezone: true } },
      },
    });
    for (const goal of annualGoals) {
      const deadline = formatDateOnly(goal.deadline);
      if (!deadline) continue;
      const today = todayInTimeZone(goal.user.timezone, now);
      const diff = daysBetween(today, deadline);
      if (diff < 0 || diff > GOAL_DEADLINE_WINDOW_DAYS) continue;
      const result = await this.createNotification({
        userId: goal.userId,
        type: 'GOAL_DEADLINE',
        miloMood: 'reminder',
        title: 'Mục tiêu đến hạn',
        body: `Mục tiêu "${goal.title}" sẽ đến hạn vào ${deadline.split('-').reverse().join('/')}.`,
        linkPath: '/goals',
        dedupeKey: `goal-deadline:annual:${goal.id}:${deadline}`,
        now,
      });
      if (result.created) created += 1;
    }

    const savingsGoals = await this.prisma.savingsGoal.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        deadline: { gte: from, lte: to },
      },
      select: {
        id: true,
        userId: true,
        name: true,
        deadline: true,
        user: { select: { timezone: true } },
      },
    });
    for (const goal of savingsGoals) {
      const deadline = formatDateOnly(goal.deadline);
      if (!deadline) continue;
      const today = todayInTimeZone(goal.user.timezone, now);
      const diff = daysBetween(today, deadline);
      if (diff < 0 || diff > GOAL_DEADLINE_WINDOW_DAYS) continue;
      const result = await this.createNotification({
        userId: goal.userId,
        type: 'GOAL_DEADLINE',
        miloMood: 'reminder',
        title: 'Mục tiêu đến hạn',
        body: `Quỹ tiết kiệm "${goal.name}" sẽ đến hạn vào ${deadline.split('-').reverse().join('/')}.`,
        linkPath: `/savings/${goal.id}`,
        dedupeKey: `goal-deadline:savings:${goal.id}:${deadline}`,
        now,
      });
      if (result.created) created += 1;
    }
    return created;
  }

  /**
   * Proactive "event is coming up" reminder: events 3–7 days ahead (the
   * per-event `reminderMinutesBefore` job covers the near term). Deterministic,
   * deduped per event + start instant.
   */
  private async runUpcomingEvents(now: Date): Promise<number> {
    const from = new Date(now.getTime() + 3 * DAY_MS);
    const to = new Date(now.getTime() + 7 * DAY_MS);
    const events = await this.prisma.event.findMany({
      where: {
        deletedAt: null,
        status: { notIn: ['CANCELLED', 'COMPLETED'] },
        startAt: { gte: from, lte: to },
      },
      select: {
        id: true,
        userId: true,
        title: true,
        category: true,
        startAt: true,
        user: { select: { timezone: true } },
      },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    });
    let created = 0;
    for (const event of events) {
      const timezone = event.user.timezone ?? 'Asia/Ho_Chi_Minh';
      const today = todayInTimeZone(timezone, now);
      const eventDate = localDateOf(event.startAt, timezone);
      const daysUntil = daysBetween(today, eventDate);
      if (daysUntil < 3 || daysUntil > 7) continue;
      const result = await this.createNotification({
        userId: event.userId,
        type: 'EVENT_REMINDER',
        miloMood: eventMood(event.category),
        title: `Sắp tới: ${event.title}`,
        body: `Sự kiện "${event.title}" diễn ra sau ${daysUntil} ngày (${eventDate.split('-').reverse().join('/')}).`,
        linkPath: `/events/${event.id}`,
        dedupeKey: `event-upcoming:${event.id}:${event.startAt.toISOString()}`,
        now,
      });
      if (result.created) created += 1;
    }
    return created;
  }

  /**
   * Savings goal milestones: 50% and 100% of the target reached. Only goals
   * that actually exist in Postgres (the savings UI still keeps some data in
   * localStorage), so an empty table simply produces nothing.
   */
  private async runSavingsMilestones(now: Date): Promise<number> {
    const goals = await this.prisma.savingsGoal.findMany({
      where: { deletedAt: null, status: 'ACTIVE' },
      select: {
        id: true,
        userId: true,
        name: true,
        targetAmount: true,
        contributions: { where: { deletedAt: null }, select: { amount: true, direction: true } },
      },
    });
    let created = 0;
    for (const goal of goals) {
      if (!goal.targetAmount) continue;
      const target = toCents(goal.targetAmount);
      if (target <= 0n) continue;
      let saved = 0n;
      for (const contribution of goal.contributions ?? []) {
        const cents = toCents(contribution.amount);
        saved += contribution.direction === 'WITHDRAW' ? -cents : cents;
      }
      if (saved <= 0n) continue;
      const milestones: Array<{ key: '50' | '100'; reached: boolean; label: string }> = [
        { key: '50', reached: saved * 100n >= target * 50n, label: '50%' },
        { key: '100', reached: saved * 100n >= target * 100n, label: '100%' },
      ];
      for (const milestone of milestones) {
        if (!milestone.reached) continue;
        const result = await this.createNotification({
          userId: goal.userId,
          type: 'GOAL_DEADLINE',
          miloMood: 'celebration',
          title:
            milestone.key === '100'
              ? `Hoàn thành mục tiêu "${goal.name}"!`
              : `Quỹ "${goal.name}" đã đạt ${milestone.label}`,
          body:
            milestone.key === '100'
              ? `Bạn đã tích đủ ${formatVnd(target)} cho "${goal.name}". Tuyệt vời!`
              : `Bạn đã tích được ${formatVnd(saved)} / ${formatVnd(target)} cho "${goal.name}".`,
          linkPath: `/savings/${goal.id}`,
          dedupeKey: `savings-milestone:${goal.id}:${milestone.key}`,
          now,
        });
        if (result.created) created += 1;
      }
    }
    return created;
  }

  private async runPendingDeliveryRetries(now: Date): Promise<number> {
    const pending = await this.prisma.notificationDelivery.findMany({
      where: { status: 'PENDING' },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      take: 100,
    });
    let dispatched = 0;
    for (const delivery of pending) {
      if (delivery.attemptCount >= delivery.maxAttempts) {
        await this.prisma.notificationDelivery.updateMany({
          where: { id: delivery.id, status: 'PENDING' },
          data: {
            status: 'FAILED',
            lastErrorCode: delivery.lastErrorCode ?? 'PROVIDER_TIMEOUT',
          },
        });
        continue;
      }
      const lastAttempt = delivery.lastAttemptAt?.getTime() ?? 0;
      if (lastAttempt > 0 && now.getTime() - lastAttempt < retryDelayMs(delivery.attemptCount)) {
        continue;
      }
      if (await this.dispatchDelivery(delivery.id, { now })) dispatched += 1;
    }
    return dispatched;
  }

  private async runCleanup(now: Date): Promise<{
    cleanedNotifications: number;
    cleanedZaloStates: number;
    expiredDrafts: number;
    purgedDrafts: number;
    purgedMemories: number;
  }> {
    const notificationCutoff = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS);
    const deletedNotifications = await this.prisma.notification.deleteMany({
      where: { createdAt: { lt: notificationCutoff } },
    });
    const deletedZaloStates = await this.prisma.zaloLinkState.deleteMany({
      where: {
        OR: [{ expiresAt: { lte: now } }, { usedAt: { not: null } }],
      },
    });
    const expiredDrafts = await this.prisma.agentEventDraft.updateMany({
      where: { status: 'PENDING', expiresAt: { lte: now } },
      data: { status: 'EXPIRED' },
    });
    const draftCutoff = new Date(now.getTime() - EVENT_DRAFT_PURGE_DAYS * DAY_MS);
    const purgedDrafts = await this.prisma.agentEventDraft.deleteMany({
      where: {
        status: { in: ['CONFIRMED', 'DISCARDED', 'EXPIRED'] },
        updatedAt: { lt: draftCutoff },
      },
    });
    const expiredMemories = await this.prisma.aiMemory.deleteMany({
      where: { expiresAt: { lte: now } },
    });
    return {
      purgedMemories: expiredMemories.count,
      cleanedNotifications: deletedNotifications.count,
      cleanedZaloStates: deletedZaloStates.count,
      expiredDrafts: expiredDrafts.count,
      purgedDrafts: purgedDrafts.count,
    };
  }
}

function daysBetween(fromDate: string, toDate: string): number {
  const from = Date.parse(`${fromDate}T00:00:00.000Z`);
  const to = Date.parse(`${toDate}T00:00:00.000Z`);
  return Math.round((to - from) / DAY_MS);
}

/** Milo mood for an event reminder, by the event's category. */
export function eventMood(category: string): MiloMood {
  if (category === 'BIRTHDAY' || category === 'ANNIVERSARY') return 'love';
  if (category === 'TRAVEL') return 'travel';
  return 'reminder';
}
