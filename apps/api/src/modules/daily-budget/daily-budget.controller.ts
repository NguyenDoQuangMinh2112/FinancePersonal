import { Body, Controller, Get, Patch } from '@nestjs/common';
import { upsertDailyBudgetConfigSchema, type DailyBudgetConfigDto } from '@finmate/contracts';
import { parseInput } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { DailyBudgetService } from './daily-budget.service';

@Controller('daily-budget-config')
export class DailyBudgetController {
  constructor(private readonly dailyBudget: DailyBudgetService) {}

  @Get()
  get(@CurrentUser() user: AuthUser): Promise<DailyBudgetConfigDto | null> {
    return this.dailyBudget.get(user.userId);
  }

  @Patch()
  upsert(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ): Promise<DailyBudgetConfigDto> {
    return this.dailyBudget.upsert(user.userId, parseInput(upsertDailyBudgetConfigSchema, body));
  }
}
