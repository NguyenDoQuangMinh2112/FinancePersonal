import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  completeZaloLinkSchema,
  createWebPushSubscriptionSchema,
  notificationDeliveryListQuerySchema,
  notificationListQuerySchema,
  notificationTestSchema,
  updateNotificationPreferencesSchema,
  type NotificationDeliveryDto,
  type NotificationDeliveryListResponse,
  type NotificationDto,
  type NotificationListResponse,
  type NotificationPreferencesDto,
  type NotificationReadAllResponse,
  type NotificationTestResponse,
  type WebPushConfigDto,
  type WebPushSubscriptionDto,
  type ZaloLinkCompleteResponse,
  type ZaloLinkStartResponse,
  type ZaloStatusDto,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { RateLimitService } from '../auth/rate-limit.service';
import { NotificationsService } from './notifications.service';

const MINUTE_MS = 60_000;

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly rateLimits: RateLimitService,
  ) {}

  // 16.0 In-app notification center
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<NotificationListResponse> {
    return this.notifications.listNotifications(
      user.userId,
      parseInput(notificationListQuerySchema, query),
    );
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  async readAll(@CurrentUser() user: AuthUser): Promise<NotificationReadAllResponse> {
    return this.notifications.markAllNotificationsRead(user.userId);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  async read(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<NotificationDto> {
    return this.notifications.markNotificationRead(user.userId, parseUuid(id));
  }

  // 16.1 Preferences
  @Get('preferences')
  async preferences(@CurrentUser() user: AuthUser): Promise<NotificationPreferencesDto> {
    return this.notifications.getPreferences(user.userId);
  }

  @Patch('preferences')
  async updatePreferences(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ): Promise<NotificationPreferencesDto> {
    return this.notifications.updatePreferences(
      user.userId,
      parseInput(updateNotificationPreferencesSchema, body),
    );
  }

  // 16.2 Web Push subscriptions
  @Get('web-push/config')
  async webPushConfig(): Promise<WebPushConfigDto> {
    return this.notifications.getWebPushConfig();
  }

  @Get('web-push/subscriptions')
  async listWebPushSubscriptions(
    @CurrentUser() user: AuthUser,
  ): Promise<{ data: WebPushSubscriptionDto[] }> {
    return this.notifications.listWebPushSubscriptions(user.userId);
  }

  @Post('web-push/subscriptions')
  async createWebPushSubscription(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<WebPushSubscriptionDto> {
    this.rateLimits.consumeBucket('notifications:web-push-subscribe', user.userId, 30, MINUTE_MS);
    const input = parseInput(createWebPushSubscriptionSchema, body);
    const result = await this.notifications.createWebPushSubscription(user.userId, input);
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result.subscription;
  }

  @Delete('web-push/subscriptions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteWebPushSubscription(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.notifications.deleteWebPushSubscription(user.userId, parseUuid(id));
  }

  // 16.3 Zalo ZNS link
  @Get('zalo')
  async zaloStatus(@CurrentUser() user: AuthUser): Promise<ZaloStatusDto> {
    return this.notifications.getZaloStatus(user.userId);
  }

  @Post('zalo/link')
  @HttpCode(HttpStatus.CREATED)
  async startZaloLink(@CurrentUser() user: AuthUser): Promise<ZaloLinkStartResponse> {
    this.rateLimits.consumeBucket('notifications:zalo-link', user.userId, 10, MINUTE_MS);
    return this.notifications.startZaloLink(user.userId);
  }

  @Post('zalo/link/complete')
  @HttpCode(HttpStatus.OK)
  async completeZaloLink(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ): Promise<ZaloLinkCompleteResponse> {
    return this.notifications.completeZaloLink(
      user.userId,
      parseInput(completeZaloLinkSchema, body),
    );
  }

  @Delete('zalo/link')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unlinkZalo(@CurrentUser() user: AuthUser): Promise<void> {
    await this.notifications.unlinkZalo(user.userId);
  }

  // 16.4 Delivery ledger, retries and test
  @Get('deliveries')
  async listDeliveries(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<NotificationDeliveryListResponse> {
    return this.notifications.listDeliveries(
      user.userId,
      parseInput(notificationDeliveryListQuerySchema, query),
    );
  }

  @Post('deliveries/:id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  async retryDelivery(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<NotificationDeliveryDto> {
    this.rateLimits.consumeBucket('notifications:delivery-retry', user.userId, 10, MINUTE_MS);
    return this.notifications.retryDelivery(user.userId, parseUuid(id));
  }

  @Post('test')
  @HttpCode(HttpStatus.OK)
  async test(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ): Promise<NotificationTestResponse> {
    this.rateLimits.consumeBucket('notifications:test', user.userId, 5, MINUTE_MS);
    return this.notifications.sendTestNotification(
      user.userId,
      parseInput(notificationTestSchema, body),
    );
  }

  @Get(':id/deliveries')
  async listNotificationDeliveries(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<{ data: NotificationDeliveryDto[] }> {
    return this.notifications.listNotificationDeliveries(user.userId, parseUuid(id));
  }
}
