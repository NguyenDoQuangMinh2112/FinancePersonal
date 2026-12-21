import { Controller, Get, Query } from '@nestjs/common';
import { periodQuerySchema, type DashboardDto } from '@finmate/contracts';
import { parseInput } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  get(@CurrentUser() user: AuthUser, @Query() query: unknown): Promise<DashboardDto> {
    return this.dashboard.get(user.userId, parseInput(periodQuerySchema, query));
  }
}
