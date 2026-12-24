import { Module } from '@nestjs/common';
import { LlmModule } from '../ai/llm/llm.module';
import { AuthModule } from '../auth/auth.module';
import { BudgetAiSuggestService } from './budget-ai-suggest.service';
import { BudgetsController } from './budgets.controller';
import { BudgetsService } from './budgets.service';

@Module({
  imports: [AuthModule, LlmModule],
  controllers: [BudgetsController],
  providers: [BudgetsService, BudgetAiSuggestService],
  exports: [BudgetsService],
})
export class BudgetsModule {}
