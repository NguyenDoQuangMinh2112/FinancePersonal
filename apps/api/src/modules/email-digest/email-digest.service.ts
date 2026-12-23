import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  type EmailDigestDeliveryListQuery,
  type EmailDigestFrequency,
  type EmailDigestPreferencesDto,
  type EmailDigestPreviewDto,
  type EmailDigestUnsubscribeResponse,
  type NotificationDeliveryListResponse,
  type NotificationTestResponse,
  type UpdateEmailDigestPreferencesInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { unprocessable } from '../../common/api-error';
import { isInQuietHours, localTimeOf, todayInTimeZone, zonedToUtc } from '../../common/date';
import { EMAIL_LOGO_DATA_URI } from '../../common/email-layout';
import type { AppEnv } from '../../config/env';
import {
  followingDigestPeriod,
  lastCompleteDigestPeriod,
  type DigestPeriod,
} from '../../domain/dates/digest-period';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationEngineService } from '../notifications/notification-engine.service';
import {
  channelUnavailable,
  providerUnavailable,
  toDeliveryDto,
} from '../notifications/notifications.service';
import {
  digestDedupeKey,
  digestLinkPath,
  digestNotificationCopy,
  digestTestDedupeKey,
  renderDigestEmail,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from './email-digest-template';

const DEFAULT_SEND_TIME = '08:00';

export interface DigestSchedule {
  frequency: EmailDigestFrequency;
  /** Local `HH:mm`. */
  sendTime: string;
  timeZone: string;
}

export function digestDueAt(period: DigestPeriod, sendTime: string, timeZone: string): Date {
  const [hour = 0, minute = 0] = sendTime.split(':').map(Number);
  const [year = 1970, month = 1, day = 1] = period.dueDate.split('-').map(Number);
  return zonedToUtc({ year, month, day, hour, minute }, timeZone);
}

/**
 * The last complete period when its digest is due at `now`: from its due instant until the next
 * period ends (catch-up after downtime). Periods that fell due before `since` (the digest was off,
 * or had another frequency) are never sent. Quiet hours are checked by the caller.
 */
export function dueDigestPeriod(
  schedule: DigestSchedule & { since: Date | null },
  now: Date,
): DigestPeriod | null {
  const period = lastCompleteDigestPeriod(
    schedule.frequency,
    todayInTimeZone(schedule.timeZone, now),
  );
  const dueAt = digestDueAt(period, schedule.sendTime, schedule.timeZone);
  if (dueAt > now || (schedule.since && dueAt < schedule.since)) return null;
  return period;
}

export function nextDigestSendAt(schedule: DigestSchedule, now: Date): Date {
  const period = lastCompleteDigestPeriod(
    schedule.frequency,
    todayInTimeZone(schedule.timeZone, now),
  );
  const dueAt = digestDueAt(period, schedule.sendTime, schedule.timeZone);
  return dueAt > now
    ? dueAt
    : digestDueAt(followingDigestPeriod(period), schedule.sendTime, schedule.timeZone);
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function errorLabel(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code;
  return error instanceof Error ? error.name : 'unknown';
}

/** Milo Email Digest (API §16.5): preferences, preview, test send, ledger, unsubscribe, schedule. */
@Injectable()
export class EmailDigestService {
  private readonly logger = new Logger(EmailDigestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly activity: ActivityService,
    private readonly engine: NotificationEngineService,
  ) {}

  private emailAvailable(): boolean {
    return this.engine.getAvailability().email;
  }

  private secret(): string {
    return this.config.get('JWT_ACCESS_SECRET', { infer: true });
  }

  private async digestUser(userId: string): Promise<{
    email: string;
    timeZone: string;
    enabled: boolean;
    frequency: EmailDigestFrequency;
    sendTime: string;
  }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        email: true,
        timezone: true,
        notificationPreference: {
          select: {
            emailDigestEnabled: true,
            emailDigestFrequency: true,
            emailDigestSendTime: true,
          },
        },
      },
    });
    const prefs = user.notificationPreference;
    return {
      email: user.email,
      timeZone: user.timezone,
      enabled: prefs?.emailDigestEnabled ?? false,
      frequency: prefs?.emailDigestFrequency ?? 'MONTHLY',
      sendTime: prefs?.emailDigestSendTime ?? DEFAULT_SEND_TIME,
    };
  }

  async getPreferences(userId: string, now = new Date()): Promise<EmailDigestPreferencesDto> {
    const user = await this.digestUser(userId);
    const available = this.emailAvailable();
    return {
      enabled: user.enabled,
      available,
      frequency: user.frequency,
      sendTime: user.sendTime,
      timezone: user.timeZone,
      recipientEmail: user.email,
      nextSendAt:
        user.enabled && available
          ? nextDigestSendAt(
              { frequency: user.frequency, sendTime: user.sendTime, timeZone: user.timeZone },
              now,
            ).toISOString()
          : null,
    };
  }

  async updatePreferences(
    userId: string,
    input: UpdateEmailDigestPreferencesInput,
    now = new Date(),
  ): Promise<EmailDigestPreferencesDto> {
    if (input.enabled === true && !this.emailAvailable()) {
      throw channelUnavailable('Email channel is unavailable.');
    }
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.notificationPreference.findUnique({
        where: { userId },
        select: { emailDigestEnabled: true, emailDigestFrequency: true },
      });
      const wasEnabled = current?.emailDigestEnabled ?? false;
      const enabled = input.enabled ?? wasEnabled;
      const frequencyChanged =
        input.frequency !== undefined &&
        input.frequency !== (current?.emailDigestFrequency ?? 'MONTHLY');
      const data = {
        emailDigestEnabled: input.enabled,
        emailDigestFrequency: input.frequency,
        emailDigestSendTime: input.sendTime,
        // Enabling or re-cadencing starts fresh: no surprise catch-up email for a past period.
        ...(enabled && (!wasEnabled || frequencyChanged) ? { emailDigestSince: now } : {}),
      };
      await tx.notificationPreference.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
      await this.activity.log(tx, {
        userId,
        action: 'notification.email_digest_updated',
        entityType: 'notification_preference',
        entityId: userId,
        summary: 'Updated email digest preferences',
      });
    });
    return this.getPreferences(userId, now);
  }

  async preview(
    userId: string,
    frequency?: EmailDigestFrequency,
    now = new Date(),
  ): Promise<EmailDigestPreviewDto> {
    const user = await this.digestUser(userId);
    const period = lastCompleteDigestPeriod(
      frequency ?? user.frequency,
      todayInTimeZone(user.timeZone, now),
    );
    return renderDigestEmail(period, {
      webOrigin: this.config.get('WEB_ORIGIN', { infer: true }),
      unsubscribeToken: signUnsubscribeToken(userId, this.secret(), now),
      logoSrc: EMAIL_LOGO_DATA_URI,
    });
  }

  /** Sends the last complete period's digest to the account email now (needs the channel, not the toggle). */
  async sendTest(userId: string, now = new Date()): Promise<NotificationTestResponse> {
    if (!this.emailAvailable()) throw channelUnavailable('Email channel is unavailable.');
    const user = await this.digestUser(userId);
    const period = lastCompleteDigestPeriod(user.frequency, todayInTimeZone(user.timeZone, now));
    const { notificationId, deliveryId } = await this.createDigest(
      userId,
      period,
      digestTestDedupeKey(period, randomUUID()),
      now,
      true,
    );
    const result = await this.engine.dispatchDelivery(deliveryId, { testMode: true, now });
    if (!result || result.status !== 'SENT') {
      throw providerUnavailable({ notificationId, deliveryId });
    }
    return { notificationId, deliveryId, status: result.status };
  }

  async listDeliveries(
    userId: string,
    query: EmailDigestDeliveryListQuery,
  ): Promise<NotificationDeliveryListResponse> {
    const where: Prisma.NotificationDeliveryWhereInput = {
      userId,
      channel: 'EMAIL',
      notification: { type: 'REPORT_DIGEST' },
    };
    const [total, rows] = await Promise.all([
      this.prisma.notificationDelivery.count({ where }),
      this.prisma.notificationDelivery.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      data: rows.map(toDeliveryDto),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  }

  /** Public, idempotent: an already-disabled (or deleted) account still gets `{ unsubscribed: true }`. */
  async unsubscribe(token: string, now = new Date()): Promise<EmailDigestUnsubscribeResponse> {
    const userId = verifyUnsubscribeToken(token, this.secret(), now);
    if (!userId) {
      throw unprocessable(
        API_ERROR_CODES.VALIDATION_ERROR,
        'Unsubscribe link is invalid or expired.',
        { code: 'EMAIL_DIGEST_TOKEN_INVALID' },
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.notificationPreference.updateMany({
        where: { userId, emailDigestEnabled: true },
        data: { emailDigestEnabled: false },
      });
      if (count > 0) {
        await this.activity.log(tx, {
          userId,
          action: 'notification.email_digest_unsubscribed',
          entityType: 'notification_preference',
          entityId: userId,
          summary: 'Unsubscribed from the email digest',
        });
      }
    });
    return { unsubscribed: true };
  }

  /**
   * Scheduler entry: at most one digest per user per period. Concurrent runs are safe (the unique
   * (user_id, dedupe_key) makes the loser's insert fail with P2002); one user's failure never
   * stops the others. Returns the number of digests created.
   */
  async runDueDigests(now = new Date()): Promise<number> {
    if (!this.emailAvailable()) return 0;
    const rows = await this.prisma.notificationPreference.findMany({
      where: { emailDigestEnabled: true, user: { deletedAt: null } },
      select: {
        userId: true,
        emailDigestFrequency: true,
        emailDigestSendTime: true,
        emailDigestSince: true,
        quietHoursEnabled: true,
        quietHoursStart: true,
        quietHoursEnd: true,
        user: { select: { timezone: true } },
      },
    });
    let created = 0;
    for (const row of rows) {
      try {
        const timeZone = row.user.timezone;
        const period = dueDigestPeriod(
          {
            frequency: row.emailDigestFrequency,
            sendTime: row.emailDigestSendTime,
            timeZone,
            since: row.emailDigestSince,
          },
          now,
        );
        if (!period) continue;
        // Quiet hours defer the digest to a later tick; they never drop it.
        if (
          row.quietHoursEnabled &&
          isInQuietHours(localTimeOf(now, timeZone), row.quietHoursStart, row.quietHoursEnd)
        ) {
          continue;
        }
        const dedupeKey = digestDedupeKey(period);
        const existing = await this.prisma.notification.findFirst({
          where: { userId: row.userId, dedupeKey },
          select: { id: true },
        });
        if (existing) continue;
        const { deliveryId } = await this.createDigest(row.userId, period, dedupeKey, now);
        created += 1;
        await this.engine.dispatchDelivery(deliveryId, { now });
      } catch (error) {
        if (isUniqueViolation(error)) continue;
        this.logger.warn(`Email digest failed for user ${row.userId}: ${errorLabel(error)}`);
      }
    }
    return created;
  }

  /** The in-app REPORT_DIGEST row and its single EMAIL delivery, in one atomic insert. */
  private async createDigest(
    userId: string,
    period: DigestPeriod,
    dedupeKey: string,
    now: Date,
    test = false,
  ): Promise<{ notificationId: string; deliveryId: string }> {
    const notificationId = randomUUID();
    const deliveryId = randomUUID();
    await this.prisma.notification.create({
      data: {
        id: notificationId,
        userId,
        type: 'REPORT_DIGEST',
        ...digestNotificationCopy(period, test),
        linkPath: digestLinkPath(period),
        dedupeKey,
        createdAt: now,
        deliveries: {
          create: { id: deliveryId, channel: 'EMAIL', status: 'PENDING', createdAt: now },
        },
      },
    });
    return { notificationId, deliveryId };
  }
}
