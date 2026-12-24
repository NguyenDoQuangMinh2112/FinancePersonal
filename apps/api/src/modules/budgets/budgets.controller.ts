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
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import {
  aiBudgetSuggestRequestSchema,
  budgetQuerySchema,
  createBudgetSchema,
  updateBudgetSchema,
  type AiBudgetSuggestResponse,
  type BudgetDto,
  type BudgetListResponse,
} from '@finmate/contracts';
import type { AppEnv } from '../../config/env';
import { requestIdFor } from '../../common/error.filter';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { aiRateLimitRules } from '../auth/ai-rate-limit';
import { RateLimitService } from '../auth/rate-limit.service';
import { BudgetAiSuggestService } from './budget-ai-suggest.service';
import { BudgetsService } from './budgets.service';

@Controller('budgets')
export class BudgetsController {
  constructor(
    private readonly budgets: BudgetsService,
    private readonly aiSuggest: BudgetAiSuggestService,
    private readonly rateLimits: RateLimitService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  /** Milo's budget allocation suggestion: deterministic averages, LLM only explains. Never writes. */
  @Post('ai-suggest')
  @HttpCode(HttpStatus.OK)
  async aiSuggestBudget(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
    @Req() req: Request,
  ): Promise<AiBudgetSuggestResponse> {
    this.rateLimits.consumeRules(user.userId, aiRateLimitRules(this.config, 'ai:budget-suggest'));
    return this.aiSuggest.suggest(
      user.userId,
      parseInput(aiBudgetSuggestRequestSchema, body ?? {}),
      requestIdFor(req),
    );
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: unknown): Promise<BudgetListResponse> {
    return this.budgets.list(user.userId, parseInput(budgetQuerySchema, query));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<BudgetDto> {
    return this.budgets.create(user.userId, parseInput(createBudgetSchema, body));
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<BudgetDto> {
    return this.budgets.get(user.userId, parseUuid(id, 'id'));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<BudgetDto> {
    return this.budgets.update(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateBudgetSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.budgets.remove(user.userId, parseUuid(id, 'id'));
  }
}
