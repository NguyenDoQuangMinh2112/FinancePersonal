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
  annualGoalListQuerySchema,
  countProgressSchema,
  createAnnualGoalSchema,
  updateAnnualGoalSchema,
  type AnnualGoalDetailDto,
  type AnnualGoalDto,
  type AnnualGoalListResponse,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { AnnualGoalsService } from './annual-goals.service';

@Controller('annual-goals')
export class AnnualGoalsController {
  constructor(private readonly goals: AnnualGoalsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<AnnualGoalListResponse> {
    return this.goals.list(user.userId, parseInput(annualGoalListQuerySchema, query));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<AnnualGoalDto> {
    return this.goals.create(user.userId, parseInput(createAnnualGoalSchema, body));
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<AnnualGoalDetailDto> {
    return this.goals.get(user.userId, parseUuid(id, 'id'));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<AnnualGoalDto> {
    return this.goals.update(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateAnnualGoalSchema, body),
    );
  }

  @Post(':id/count-progress')
  @HttpCode(HttpStatus.OK)
  countProgress(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<AnnualGoalDto> {
    return this.goals.countProgress(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(countProgressSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.goals.remove(user.userId, parseUuid(id, 'id'));
  }
}
