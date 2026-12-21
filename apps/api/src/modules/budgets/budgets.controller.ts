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
  budgetQuerySchema,
  createBudgetSchema,
  updateBudgetSchema,
  type BudgetDto,
  type BudgetListResponse,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { BudgetsService } from './budgets.service';

@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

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
