import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Notification, type NotificationDelivery } from '@prisma/client';
import {
  API_ERROR_CODES,
  DEFAULT_TIMEZONE,
  type CompleteZaloLinkInput,
  type CreateWebPushSubscriptionInput,
  type ExternalNotificationType,
  type NotificationChannel,
  type NotificationDeliveryDto,
  type NotificationDeliveryListQuery,
  type NotificationDeliveryListResponse,
  type NotificationDto,
  type NotificationListQuery,
  type NotificationListResponse,
  type NotificationPreferencesDto,
  type NotificationReadAllResponse,
  type NotificationTestInput,
  type NotificationTestResponse,
  type UpdateNotificationPreferencesInput,
  type WebPushConfigDto,
  type WebPushSubscriptionDto,
  type ZaloLinkCompleteResponse,
  type ZaloLinkStartResponse,
  type ZaloStatusDto,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { ApiError, notFound, unprocessable, validationError } from '../../common/api-error';
import type { AppEnv } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  TEST_NOTIFICATION_COPY,
  channelAvailability,
  type NotificationAvailability,
} from './notification-config';
import { NotificationEngineService } from './notification-engine.service';
import {
  NotificationProviderUnavailableError,
  NotificationProvidersService,
} from './notification-providers.service';

const ZALO_STATE_TTL_MS = 10 * 60 * 1000;

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function uniqueTypes(values: ExternalNotificationType[]): ExternalNotificationType[] {
  return [...new Set(values)];
}

function toNotificationDto(row: Notification): NotificationDto {
  return {
    id: row.id,
    type: row.type as NotificationDto['type'],
    title: row.title,
    body: row.body,
    miloMood: (row.miloMood as NotificationDto['miloMood']) ?? 'happy',
    linkPath: row.linkPath,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toDeliveryDto(row: NotificationDelivery): NotificationDeliveryDto {
  return {
    id: row.id,
    notificationId: row.notificationId,
    channel: row.channel as NotificationDeliveryDto['channel'],
    status: row.status as NotificationDeliveryDto['status'],
    attemptCount: row.attemptCount,
    maxAttempts: row.maxAttempts,
    lastErrorCode: row.lastErrorCode,
    lastAttemptAt: row.lastAttemptAt ? row.lastAttemptAt.toISOString() : null,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toWebPushSubscriptionDto(row: {
  id: string;
  endpoint: string;
  userAgent: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  lastFailureAt: Date | null;
}): WebPushSubscriptionDto {
  return {
    id: row.id,
    endpoint: row.endpoint,
    userAgent: row.userAgent,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    lastFailureAt: row.lastFailureAt ? row.lastFailureAt.toISOString() : null,
  };
}

export function channelUnavailable(message = 'Notification channel is unavailable.'): ApiError {
  return unprocessable(API_ERROR_CODES.NOTIFICATION_CHANNEL_UNAVAILABLE, message);
}

export function providerUnavailable(details?: Record<string, unknown>): ApiError {
  return new ApiError(
    503,
    API_ERROR_CODES.NOTIFICATION_PROVIDER_UNAVAILABLE,
    'Notification provider is unavailable.',
    details,
  );
}

function zaloStateInvalid(): ApiError {
  return unprocessable(API_ERROR_CODES.VALIDATION_ERROR, 'Zalo link state is invalid or expired.', {
    code: 'ZALO_STATE_INVALID',
  });
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly activity: ActivityService,
    private readonly engine: NotificationEngineService,
    private readonly providers: NotificationProvidersService,
  ) {}

  // ---------------------------------------------------------------------------
  // 16.0 Notification center (in-app)
  // ---------------------------------------------------------------------------

  async listNotifications(
    userId: string,
    query: NotificationListQuery,
  ): Promise<NotificationListResponse> {
    const where: Prisma.NotificationWhereInput = { userId };
    if (query.unreadOnly) where.readAt = null;
    const [total, unreadCount, rows] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      data: rows.map(toNotificationDto),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
      unreadCount,
    };
  }

  async markNotificationRead(userId: string, id: string): Promise<NotificationDto> {
    const existing = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!existing) throw notFound('Notification not found.');
    if (existing.readAt) return toNotificationDto(existing);
    const updated = await this.prisma.notification.update({
      where: { id, userId },
      data: { readAt: new Date() },
    });
    return toNotificationDto(updated);
  }

  async markAllNotificationsRead(userId: string): Promise<NotificationReadAllResponse> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  // ---------------------------------------------------------------------------
  // 16.1 Preferences
  // ---------------------------------------------------------------------------

  private async userTimezone(userId: string): Promise<string> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { timezone: true },
    });
    return user?.timezone ?? DEFAULT_TIMEZONE;
  }

  async getPreferences(userId: string): Promise<NotificationPreferencesDto> {
    const [prefs, timezone] = await Promise.all([
      this.engine.loadPreferences(userId),
      this.userTimezone(userId),
    ]);
    const availability = this.engine.getAvailability();
    return {
      channels: {
        webPush: { enabled: prefs.webPushEnabled, available: availability.webPush },
        email: { enabled: prefs.emailEnabled, available: availability.email },
        zalo: { enabled: prefs.zaloEnabled, available: availability.zalo },
      },
      types: {
        webPush: prefs.webPushTypes,
        email: prefs.emailTypes,
        zalo: prefs.zaloTypes,
      },
      quietHours: {
        enabled: prefs.quietHoursEnabled,
        start: prefs.quietHoursStart,
        end: prefs.quietHoursEnd,
        timezone,
      },
    };
  }

  async updatePreferences(
    userId: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferencesDto> {
    const current = await this.engine.loadPreferences(userId);
    const availability = this.engine.getAvailability();

    const channels = {
      webPush: input.channels?.webPush ?? current.webPushEnabled,
      email: input.channels?.email ?? current.emailEnabled,
      zalo: input.channels?.zalo ?? current.zaloEnabled,
    };
    const enabling: Array<[keyof typeof channels, boolean]> = [
      ['webPush', availability.webPush],
      ['email', availability.email],
      ['zalo', availability.zalo],
    ];
    for (const [channel, available] of enabling) {
      if (input.channels?.[channel] === true && !available) {
        throw channelUnavailable();
      }
    }

    const types = {
      webPush: uniqueTypes(input.types?.webPush ?? current.webPushTypes),
      email: uniqueTypes(input.types?.email ?? current.emailTypes),
      zalo: uniqueTypes(input.types?.zalo ?? current.zaloTypes),
    };
    const quietHours = {
      enabled: input.quietHours?.enabled ?? current.quietHoursEnabled,
      start: input.quietHours?.start ?? current.quietHoursStart,
      end: input.quietHours?.end ?? current.quietHoursEnd,
    };
    if (quietHours.start === quietHours.end) {
      throw validationError('quietHours.end', 'Quiet hours start and end must differ.');
    }

    const data = {
      webPushEnabled: channels.webPush,
      emailEnabled: channels.email,
      zaloEnabled: channels.zalo,
      webPushTypes: types.webPush as Prisma.InputJsonValue,
      emailTypes: types.email as Prisma.InputJsonValue,
      zaloTypes: types.zalo as Prisma.InputJsonValue,
      quietHoursEnabled: quietHours.enabled,
      quietHoursStart: quietHours.start,
      quietHoursEnd: quietHours.end,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.notificationPreference.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
      await this.activity.log(tx, {
        userId,
        action: 'notification.preferences_updated',
        entityType: 'notification_preference',
        entityId: userId,
        summary: 'Updated notification preferences',
      });
    });
    return this.getPreferences(userId);
  }

  // ---------------------------------------------------------------------------
  // 16.2 Web Push subscriptions
  // ---------------------------------------------------------------------------

  async getWebPushConfig(): Promise<WebPushConfigDto> {
    const availability = this.engine.getAvailability();
    if (!availability.webPush) return { enabled: false, publicKey: null };
    return {
      enabled: true,
      publicKey: this.config.get('VAPID_PUBLIC_KEY', { infer: true }) ?? null,
    };
  }

  async listWebPushSubscriptions(userId: string): Promise<{ data: WebPushSubscriptionDto[] }> {
    const rows = await this.prisma.webPushSubscription.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return { data: rows.map(toWebPushSubscriptionDto) };
  }

  async createWebPushSubscription(
    userId: string,
    input: CreateWebPushSubscriptionInput,
  ): Promise<{ subscription: WebPushSubscriptionDto; created: boolean }> {
    const availability = this.engine.getAvailability();
    if (!availability.webPush) throw channelUnavailable();

    const endpointHash = sha256Hex(input.endpoint);
    const userAgent = input.userAgent?.trim() ? input.userAgent.trim().slice(0, 300) : null;
    const rotate = {
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent,
      lastFailureAt: null,
    };

    const where = { userId_endpointHash: { userId, endpointHash } };
    const { row, created } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.webPushSubscription.findUnique({ where, select: { id: true } });
      // Same browser re-subscribing rotates keys on its existing row (no duplicate rows).
      const saved = await tx.webPushSubscription.upsert({
        where,
        create: { id: randomUUID(), userId, endpointHash, ...rotate },
        update: rotate,
      });
      await this.activity.log(tx, {
        userId,
        action: 'notification.web_push_subscribed',
        entityType: 'web_push_subscription',
        entityId: saved.id,
        summary: 'Registered a Web Push subscription',
      });
      return { row: saved, created: !existing };
    });
    return { subscription: toWebPushSubscriptionDto(row), created };
  }

  async deleteWebPushSubscription(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.webPushSubscription.deleteMany({ where: { id, userId } });
      if (result.count === 0) throw notFound('Web Push subscription not found.');
      await this.activity.log(tx, {
        userId,
        action: 'notification.web_push_unsubscribed',
        entityType: 'web_push_subscription',
        entityId: id,
        summary: 'Removed a Web Push subscription',
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 16.3 Zalo ZNS link
  // ---------------------------------------------------------------------------

  async getZaloStatus(userId: string): Promise<ZaloStatusDto> {
    const [availability, prefs] = await Promise.all([
      Promise.resolve(this.engine.getAvailability()),
      this.engine.loadPreferences(userId),
    ]);
    const linked = Boolean(prefs.zaloUserId);
    return {
      enabled: availability.zalo,
      linked,
      linkedAt: linked && prefs.zaloLinkedAt ? prefs.zaloLinkedAt.toISOString() : null,
      zaloDisplayName: linked ? prefs.zaloDisplayName : null,
    };
  }

  async startZaloLink(userId: string): Promise<ZaloLinkStartResponse> {
    const availability = this.engine.getAvailability();
    const linkBase = this.config.get('ZALO_OA_LINK_URL', { infer: true });
    if (!availability.zalo || !linkBase) throw channelUnavailable();

    const state = randomBytes(32).toString('base64url');
    const stateHash = sha256Hex(state);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ZALO_STATE_TTL_MS);

    await this.prisma.$transaction(async (tx) => {
      await tx.zaloLinkState.updateMany({
        where: { userId, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      await tx.zaloLinkState.create({
        data: { id: randomUUID(), userId, stateHash, expiresAt, createdAt: now },
      });
    });

    const authorizeUrl = new URL(linkBase);
    authorizeUrl.searchParams.set('state', state);
    return {
      authorizeUrl: authorizeUrl.toString(),
      state,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async completeZaloLink(
    userId: string,
    input: CompleteZaloLinkInput,
  ): Promise<ZaloLinkCompleteResponse> {
    if (!this.engine.getAvailability().zalo) throw channelUnavailable();

    const now = new Date();
    const stateHash = sha256Hex(input.state);
    const state = await this.prisma.zaloLinkState.findUnique({ where: { stateHash } });
    if (
      !state ||
      state.userId !== userId ||
      state.usedAt !== null ||
      state.expiresAt.getTime() <= now.getTime()
    ) {
      throw zaloStateInvalid();
    }

    let identity;
    try {
      identity = await this.providers.exchangeZaloCode(input.code);
    } catch (error) {
      if (error instanceof NotificationProviderUnavailableError) {
        throw providerUnavailable();
      }
      throw error;
    }

    const linkedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.zaloLinkState.updateMany({
        where: { id: state.id, userId, usedAt: null, expiresAt: { gt: linkedAt } },
        data: { usedAt: linkedAt },
      });
      if (claimed.count === 0) throw zaloStateInvalid();
      await tx.notificationPreference.upsert({
        where: { userId },
        create: {
          userId,
          zaloUserId: identity.zaloUserId,
          zaloDisplayName: identity.zaloDisplayName,
          zaloLinkedAt: linkedAt,
        },
        update: {
          zaloUserId: identity.zaloUserId,
          zaloDisplayName: identity.zaloDisplayName,
          zaloLinkedAt: linkedAt,
        },
      });
      await this.activity.log(tx, {
        userId,
        action: 'notification.zalo_linked',
        entityType: 'zalo_link',
        entityId: state.id,
        summary: 'Linked Zalo account',
      });
    });

    return {
      linked: true,
      linkedAt: linkedAt.toISOString(),
      zaloDisplayName: identity.zaloDisplayName,
    };
  }

  async unlinkZalo(userId: string): Promise<void> {
    if (!this.engine.getAvailability().zalo) throw channelUnavailable();
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.notificationPreference.upsert({
        where: { userId },
        create: { userId, zaloEnabled: false },
        update: {
          zaloEnabled: false,
          zaloUserId: null,
          zaloDisplayName: null,
          zaloLinkedAt: null,
        },
      });
      await tx.zaloLinkState.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      });
      await this.activity.log(tx, {
        userId,
        action: 'notification.zalo_unlinked',
        entityType: 'zalo_link',
        entityId: null,
        summary: 'Unlinked Zalo account',
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 16.4 Delivery ledger, retries and test
  // ---------------------------------------------------------------------------

  async listDeliveries(
    userId: string,
    query: NotificationDeliveryListQuery,
  ): Promise<NotificationDeliveryListResponse> {
    const where: Prisma.NotificationDeliveryWhereInput = { userId };
    if (query.channel) where.channel = query.channel;
    if (query.status) where.status = query.status;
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

  async listNotificationDeliveries(
    userId: string,
    notificationId: string,
  ): Promise<{ data: NotificationDeliveryDto[] }> {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
      select: { id: true },
    });
    if (!notification) throw notFound('Notification not found.');
    const rows = await this.prisma.notificationDelivery.findMany({
      where: { notificationId, userId },
      orderBy: { channel: 'asc' },
    });
    return { data: rows.map(toDeliveryDto) };
  }

  async retryDelivery(userId: string, deliveryId: string): Promise<NotificationDeliveryDto> {
    const delivery = await this.prisma.notificationDelivery.findFirst({
      where: { id: deliveryId, userId },
    });
    if (!delivery) throw notFound('Notification delivery not found.');
    if (delivery.status !== 'FAILED') {
      throw validationError('status', 'Only failed deliveries can be retried.');
    }
    if (
      !channelAvailability(this.engine.getAvailability(), delivery.channel as NotificationChannel)
    ) {
      throw channelUnavailable();
    }

    const reset = await this.prisma.notificationDelivery.updateMany({
      where: { id: deliveryId, userId, status: 'FAILED' },
      data: {
        status: 'PENDING',
        attemptCount: 0,
        lastErrorCode: null,
        lastAttemptAt: null,
        sentAt: null,
      },
    });
    if (reset.count === 0) {
      throw validationError('status', 'Only failed deliveries can be retried.');
    }
    const row = await this.prisma.notificationDelivery.findFirst({
      where: { id: deliveryId, userId },
    });
    if (!row) throw notFound('Notification delivery not found.');

    void this.engine.dispatchDelivery(deliveryId).catch((error: unknown) => {
      this.logger.warn(
        `Manual delivery retry failed for ${deliveryId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    });
    return toDeliveryDto(row);
  }

  async sendTestNotification(
    userId: string,
    input: NotificationTestInput,
  ): Promise<NotificationTestResponse> {
    const availability: NotificationAvailability = this.engine.getAvailability();
    if (!channelAvailability(availability, input.channel)) throw channelUnavailable();

    const prefs = await this.engine.loadPreferences(userId);
    const enabled =
      input.channel === 'WEB_PUSH'
        ? prefs.webPushEnabled
        : input.channel === 'EMAIL'
          ? prefs.emailEnabled
          : prefs.zaloEnabled;
    if (!enabled) throw channelUnavailable();
    if (input.channel === 'ZALO_ZNS' && !prefs.zaloUserId) throw channelUnavailable();
    if (input.channel === 'WEB_PUSH') {
      const subscriptions = await this.prisma.webPushSubscription.count({ where: { userId } });
      if (subscriptions === 0) throw channelUnavailable();
    }

    const now = new Date();
    const { notification } = await this.engine.createNotification({
      userId,
      type: 'SYSTEM',
      title: TEST_NOTIFICATION_COPY.title,
      body: TEST_NOTIFICATION_COPY.body,
      linkPath: '/settings?tab=notifications',
      now,
      fanOut: false,
    });
    const deliveryId = randomUUID();
    await this.prisma.notificationDelivery.create({
      data: {
        id: deliveryId,
        notificationId: notification.id,
        userId,
        channel: input.channel,
        status: 'PENDING',
        createdAt: now,
      },
    });
    const result = await this.engine.dispatchDelivery(deliveryId, { testMode: true, now });
    if (!result || result.status !== 'SENT') {
      throw providerUnavailable({ notificationId: notification.id, deliveryId });
    }
    return { notificationId: notification.id, deliveryId, status: result.status };
  }
}
