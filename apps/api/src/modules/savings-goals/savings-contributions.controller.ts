import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
} from '@nestjs/common';
import {
  updateContributionSchema,
  type ContributionMutationResponse,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { SavingsGoalsService } from './savings-goals.service';

@Controller('savings-contributions')
export class SavingsContributionsController {
  constructor(private readonly savings: SavingsGoalsService) {}

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ContributionMutationResponse> {
    return this.savings.updateContribution(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateContributionSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.savings.removeContribution(user.userId, parseUuid(id, 'id'));
  }
}
