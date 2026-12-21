import { Controller, Get, Query } from '@nestjs/common';
import { activityQuerySchema, type ActivityListResponse } from '@finmate/contracts';
import { parseInput } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { ActivityFeedService } from './activity.service';

@Controller('activity')
export class ActivityController {
  constructor(private readonly activity: ActivityFeedService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: unknown): Promise<ActivityListResponse> {
    return this.activity.list(user.userId, parseInput(activityQuerySchema, query));
  }
}
