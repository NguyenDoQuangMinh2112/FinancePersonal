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
  createShoppingItemSchema,
  markPurchasedSchema,
  shoppingListQuerySchema,
  updateShoppingItemSchema,
  type ShoppingAiEvaluateResponse,
  type ShoppingItemDto,
  type ShoppingListResponse,
  type TransactionDetailDto,
} from '@finmate/contracts';
import type { AppEnv } from '../../config/env';
import { requestIdFor } from '../../common/error.filter';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { aiRateLimitRules } from '../auth/ai-rate-limit';
import { RateLimitService } from '../auth/rate-limit.service';
import { ShoppingAiEvaluateService } from './shopping-ai-evaluate.service';
import { ShoppingService } from './shopping.service';

@Controller('shopping-items')
export class ShoppingController {
  constructor(
    private readonly shopping: ShoppingService,
    private readonly aiEvaluate: ShoppingAiEvaluateService,
    private readonly rateLimits: RateLimitService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  /** Milo's "should I buy this now?" verdict: deterministic numbers, LLM only writes the advice. */
  @Post(':id/ai-evaluate')
  @HttpCode(HttpStatus.OK)
  async evaluate(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<ShoppingAiEvaluateResponse> {
    this.rateLimits.consumeRules(
      user.userId,
      aiRateLimitRules(this.config, 'ai:shopping-evaluate'),
    );
    return this.aiEvaluate.evaluate(user.userId, parseUuid(id, 'id'), requestIdFor(req));
  }

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<ShoppingListResponse> {
    return this.shopping.list(user.userId, parseInput(shoppingListQuerySchema, query));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<ShoppingItemDto> {
    return this.shopping.create(user.userId, parseInput(createShoppingItemSchema, body));
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<ShoppingItemDto> {
    return this.shopping.get(user.userId, parseUuid(id, 'id'));
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ShoppingItemDto> {
    return this.shopping.update(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateShoppingItemSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.shopping.remove(user.userId, parseUuid(id, 'id'));
  }

  @Post(':id/mark-purchased')
  @HttpCode(HttpStatus.OK)
  async markPurchased(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<{ item: ShoppingItemDto; transaction: TransactionDetailDto }> {
    return this.shopping.markPurchased(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(markPurchasedSchema, body),
    );
  }

  @Post(':id/revert-purchase')
  @HttpCode(HttpStatus.OK)
  async revertPurchase(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<{ item: ShoppingItemDto }> {
    return this.shopping.revertPurchase(user.userId, parseUuid(id, 'id'));
  }
}
