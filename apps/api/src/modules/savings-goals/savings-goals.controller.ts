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
  contributionListQuerySchema,
  createContributionSchema,
  createSavingsGoalSchema,
  savingsGoalListQuerySchema,
  updateSavingsGoalSchema,
  type ContributionListResponse,
  type ContributionMutationResponse,
  type SavingsGoalDetailDto,
  type SavingsGoalDto,
  type SavingsGoalListResponse,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { SavingsGoalsService } from './savings-goals.service';

@Controller('savings-goals')
export class SavingsGoalsController {
  constructor(private readonly savings: SavingsGoalsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<SavingsGoalListResponse> {
    return this.savings.list(user.userId, parseInput(savingsGoalListQuerySchema, query));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<SavingsGoalDto> {
    return this.savings.create(user.userId, parseInput(createSavingsGoalSchema, body));
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<SavingsGoalDetailDto> {
    return this.savings.get(user.userId, parseUuid(id, 'id'));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<SavingsGoalDto> {
    return this.savings.update(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateSavingsGoalSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.savings.remove(user.userId, parseUuid(id, 'id'));
  }

  @Post(':id/contributions')
  @HttpCode(HttpStatus.CREATED)
  createContribution(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ContributionMutationResponse> {
    return this.savings.createContribution(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(createContributionSchema, body),
    );
  }

  @Get(':id/contributions')
  listContributions(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: unknown,
  ): Promise<ContributionListResponse> {
    return this.savings.listContributions(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(contributionListQuerySchema, query),
    );
  }
}
