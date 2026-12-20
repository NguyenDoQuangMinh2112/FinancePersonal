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
  createRefundSchema,
  createTransactionSchema,
  transactionDryRunQuerySchema,
  transactionListQuerySchema,
  updateTransactionSchema,
  type RefundCreateResponse,
  type TransactionDetailDto,
  type TransactionDryRunResponse,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { TransactionsService } from './transactions.service';

@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() query: unknown) {
    const parsed = parseInput(transactionListQuerySchema, query);
    return this.transactions.list(user.userId, parsed);
  }

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TransactionDetailDto | TransactionDryRunResponse> {
    const { dryRun } = parseInput(transactionDryRunQuerySchema, query);
    const input = parseInput(createTransactionSchema, body);
    const result = await this.transactions.create(user.userId, input, dryRun);
    res.status(dryRun ? HttpStatus.OK : HttpStatus.CREATED);
    return result;
  }

  @Get(':id')
  async get(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<TransactionDetailDto> {
    return this.transactions.get(user.userId, parseUuid(id, 'id'));
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<TransactionDetailDto> {
    const txId = parseUuid(id, 'id');
    const input = parseInput(updateTransactionSchema, body);
    return this.transactions.update(user.userId, txId, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.transactions.remove(user.userId, parseUuid(id, 'id'));
  }

  @Post(':id/refunds')
  @HttpCode(HttpStatus.CREATED)
  async createRefund(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<RefundCreateResponse> {
    const originalId = parseUuid(id, 'id');
    const input = parseInput(createRefundSchema, body);
    return this.transactions.createRefund(user.userId, originalId, input);
  }
}
