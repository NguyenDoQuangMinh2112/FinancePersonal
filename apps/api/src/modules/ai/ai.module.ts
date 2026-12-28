import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccountsModule } from '../accounts/accounts.module';
import { AnnualGoalsModule } from '../annual-goals/annual-goals.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { CategoriesModule } from '../categories/categories.module';
import { DailyBudgetModule } from '../daily-budget/daily-budget.module';
import { EventDraftsModule } from '../event-drafts/event-drafts.module';
import { EventsModule } from '../events/events.module';
import { RecurringTransactionsModule } from '../recurring-transactions/recurring-transactions.module';
import { ReportingModule } from '../reporting/reporting.module';
import { SavingsGoalsModule } from '../savings-goals/savings-goals.module';
import { ShoppingModule } from '../shopping/shopping.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { TransfersModule } from '../transfers/transfers.module';
import { AiController } from './ai.controller';
import { AiOrchestratorService } from './ai-orchestrator.service';
import { ConversationTitleService } from './conversation-title.service';
import { EmbeddingsService } from './embeddings/embeddings.service';
import { LlmModule } from './llm/llm.module';
import { MemoryService } from './memory/memory.service';
import { ProposalService } from './proposal.service';
import { RulesAssistantService } from './rules-assistant.service';
import { ToolRegistryService } from './tool-registry.service';

@Module({
  imports: [
    TransactionsModule,
    TransfersModule,
    CategoriesModule,
    AccountsModule,
    BudgetsModule,
    SavingsGoalsModule,
    AnnualGoalsModule,
    EventsModule,
    EventDraftsModule,
    ShoppingModule,
    RecurringTransactionsModule,
    ReportingModule,
    DailyBudgetModule,
    LlmModule,
    AuthModule,
  ],
  controllers: [AiController],
  providers: [
    AiOrchestratorService,
    ProposalService,
    ToolRegistryService,
    RulesAssistantService,
    EmbeddingsService,
    MemoryService,
    ConversationTitleService,
  ],
})
export class AiModule {}
