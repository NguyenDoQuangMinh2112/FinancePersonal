import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AnnualGoalsModule } from '../annual-goals/annual-goals.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { CategoriesModule } from '../categories/categories.module';
import { EventsModule } from '../events/events.module';
import { SavingsGoalsModule } from '../savings-goals/savings-goals.module';
import { ShoppingModule } from '../shopping/shopping.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { AiController } from './ai.controller';
import { AiOrchestratorService } from './ai-orchestrator.service';
import { LlmModule } from './llm/llm.module';
import { ProposalService } from './proposal.service';
import { RulesAssistantService } from './rules-assistant.service';
import { ToolRegistryService } from './tool-registry.service';

@Module({
  imports: [
    TransactionsModule,
    CategoriesModule,
    AccountsModule,
    BudgetsModule,
    SavingsGoalsModule,
    AnnualGoalsModule,
    EventsModule,
    ShoppingModule,
    LlmModule,
  ],
  controllers: [AiController],
  providers: [
    AiOrchestratorService,
    ProposalService,
    ToolRegistryService,
    RulesAssistantService,
  ],
})
export class AiModule {}
