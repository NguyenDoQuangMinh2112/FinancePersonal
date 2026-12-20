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
  accountActivityQuerySchema,
  accountListQuerySchema,
  createAccountSchema,
  updateAccountSchema,
  type AccountActivityResponse,
  type AccountDetailDto,
  type AccountDto,
  type AccountListResponse,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { AccountsService } from './accounts.service';

@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<AccountListResponse> {
    const parsed = parseInput(accountListQuerySchema, query);
    return this.accounts.list(user.userId, parsed);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<AccountDto> {
    const input = parseInput(createAccountSchema, body);
    return this.accounts.create(user.userId, input);
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<AccountDetailDto> {
    return this.accounts.get(user.userId, parseUuid(id, 'id'));
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<AccountDto> {
    const accountId = parseUuid(id, 'id');
    const input = parseInput(updateAccountSchema, body);
    return this.accounts.update(user.userId, accountId, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.accounts.remove(user.userId, parseUuid(id, 'id'));
  }

  @Get(':id/activity')
  async activity(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: unknown,
  ): Promise<AccountActivityResponse> {
    const accountId = parseUuid(id, 'id');
    const parsed = parseInput(accountActivityQuerySchema, query);
    return this.accounts.activityList(user.userId, accountId, parsed);
  }
}
