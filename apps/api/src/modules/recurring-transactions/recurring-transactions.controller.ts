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
} from '@nestjs/common';
import {
  createRecurringSchema,
  recurringListQuerySchema,
  recurringOccurrencesQuerySchema,
  updateRecurringSchema,
  type RecurringOccurrenceListResponse,
  type RecurringRuleDetailDto,
  type RecurringRuleDto,
  type RecurringRuleListResponse,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { RecurringTransactionsService } from './recurring-transactions.service';

@Controller('recurring-transactions')
export class RecurringTransactionsController {
  constructor(private readonly recurring: RecurringTransactionsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<RecurringRuleListResponse> {
    return this.recurring.list(user.userId, parseInput(recurringListQuerySchema, query));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<RecurringRuleDto> {
    return this.recurring.create(user.userId, parseInput(createRecurringSchema, body));
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<RecurringRuleDetailDto> {
    return this.recurring.get(user.userId, parseUuid(id, 'id'));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<RecurringRuleDto> {
    return this.recurring.update(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateRecurringSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.recurring.remove(user.userId, parseUuid(id, 'id'));
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  pause(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<RecurringRuleDto> {
    return this.recurring.pause(user.userId, parseUuid(id, 'id'));
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  resume(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<RecurringRuleDto> {
    return this.recurring.resume(user.userId, parseUuid(id, 'id'));
  }

  @Get(':id/occurrences')
  occurrences(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: unknown,
  ): Promise<RecurringOccurrenceListResponse> {
    return this.recurring.occurrences(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(recurringOccurrencesQuerySchema, query),
    );
  }
}
