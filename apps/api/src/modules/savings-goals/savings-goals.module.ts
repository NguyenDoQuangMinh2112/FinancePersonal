import { Module } from '@nestjs/common';
import { SavingsContributionsController } from './savings-contributions.controller';
import { SavingsGoalsController } from './savings-goals.controller';
import { SavingsGoalsService } from './savings-goals.service';

@Module({
  controllers: [SavingsGoalsController, SavingsContributionsController],
  providers: [SavingsGoalsService],
  exports: [SavingsGoalsService],
})
export class SavingsGoalsModule {}
