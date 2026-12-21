import { Global, Module } from '@nestjs/common';
import { AccountBalanceService } from './account-balance.service';
import { ActivityService } from './activity.service';
import { LedgerMetricsService } from './ledger-metrics.service';

@Global()
@Module({
  providers: [ActivityService, AccountBalanceService, LedgerMetricsService],
  exports: [ActivityService, AccountBalanceService, LedgerMetricsService],
})
export class CommonModule {}
