import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { LlmModule } from '../ai/llm/llm.module';
import { AuthModule } from '../auth/auth.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { EventsModule } from '../events/events.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { ShoppingAiEvaluateService } from './shopping-ai-evaluate.service';
import { ShoppingController } from './shopping.controller';
import { ShoppingService } from './shopping.service';

@Module({
  imports: [TransactionsModule, AccountsModule, BudgetsModule, EventsModule, AuthModule, LlmModule],
  controllers: [ShoppingController],
  providers: [ShoppingService, ShoppingAiEvaluateService],
  exports: [ShoppingService],
})
export class ShoppingModule {}
