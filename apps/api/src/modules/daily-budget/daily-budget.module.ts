import { Module } from '@nestjs/common';
import { DailyBudgetController } from './daily-budget.controller';
import { DailyBudgetService } from './daily-budget.service';

@Module({
  controllers: [DailyBudgetController],
  providers: [DailyBudgetService],
  exports: [DailyBudgetService],
})
export class DailyBudgetModule {}
