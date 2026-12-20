import { Global, Module } from '@nestjs/common';
import { AccountBalanceService } from './account-balance.service';
import { ActivityService } from './activity.service';

@Global()
@Module({
  providers: [ActivityService, AccountBalanceService],
  exports: [ActivityService, AccountBalanceService],
})
export class CommonModule {}
