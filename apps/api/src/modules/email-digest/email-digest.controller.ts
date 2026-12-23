import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  emailDigestDeliveryListQuerySchema,
  emailDigestPreviewQuerySchema,
  emailDigestUnsubscribeSchema,
  updateEmailDigestPreferencesSchema,
  type EmailDigestPreferencesDto,
  type EmailDigestPreviewDto,
  type EmailDigestUnsubscribeResponse,
  type NotificationDeliveryListResponse,
  type NotificationTestResponse,
} from '@finmate/contracts';
import { parseInput } from '../../common/zod';
import { CurrentUser, Public, type AuthUser } from '../auth/auth.decorators';
import { RateLimitService } from '../auth/rate-limit.service';
import { EmailDigestService } from './email-digest.service';

const MINUTE_MS = 60_000;

function clientIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

// API §16.5 Milo Email Digest
@Controller('email-digests')
export class EmailDigestController {
  constructor(
    private readonly digests: EmailDigestService,
    private readonly rateLimits: RateLimitService,
  ) {}

  @Get('preferences')
  async preferences(@CurrentUser() user: AuthUser): Promise<EmailDigestPreferencesDto> {
    return this.digests.getPreferences(user.userId);
  }

  @Patch('preferences')
  async updatePreferences(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ): Promise<EmailDigestPreferencesDto> {
    return this.digests.updatePreferences(
      user.userId,
      parseInput(updateEmailDigestPreferencesSchema, body),
    );
  }

  @Get('preview')
  async preview(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<EmailDigestPreviewDto> {
    return this.digests.preview(
      user.userId,
      parseInput(emailDigestPreviewQuerySchema, query).frequency,
    );
  }

  @Post('test')
  @HttpCode(HttpStatus.OK)
  async test(@CurrentUser() user: AuthUser): Promise<NotificationTestResponse> {
    this.rateLimits.consumeBucket('email-digest:test', user.userId, 5, MINUTE_MS);
    return this.digests.sendTest(user.userId);
  }

  @Get('deliveries')
  async deliveries(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<NotificationDeliveryListResponse> {
    return this.digests.listDeliveries(
      user.userId,
      parseInput(emailDigestDeliveryListQuerySchema, query),
    );
  }

  /** Public (the link comes from an email); POST only, so link scanners can't unsubscribe anyone. */
  @Public()
  @Post('unsubscribe')
  @HttpCode(HttpStatus.OK)
  async unsubscribe(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<EmailDigestUnsubscribeResponse> {
    this.rateLimits.consumeBucket('email-digest:unsubscribe', clientIp(req), 20, MINUTE_MS);
    return this.digests.unsubscribe(parseInput(emailDigestUnsubscribeSchema, body).token);
  }
}
