import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { CategoriesModule } from '../categories/categories.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { AiController } from './ai.controller';
import { AiOrchestratorService } from './ai-orchestrator.service';
import { LlmGatewayService } from './llm/llm-gateway.service';
import { ProposalService } from './proposal.service';

@Module({
  imports: [TransactionsModule, CategoriesModule, AccountsModule],
  controllers: [AiController],
  providers: [AiOrchestratorService, LlmGatewayService, ProposalService],
})
export class AiModule {}
