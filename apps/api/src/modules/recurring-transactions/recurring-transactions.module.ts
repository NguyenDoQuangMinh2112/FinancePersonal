import { Module } from '@nestjs/common';
import { RecurringSchedulerService } from './recurring-scheduler.service';
import { RecurringTransactionsController } from './recurring-transactions.controller';
import { RecurringTransactionsService } from './recurring-transactions.service';

@Module({
  controllers: [RecurringTransactionsController],
  providers: [RecurringTransactionsService, RecurringSchedulerService],
  exports: [RecurringTransactionsService, RecurringSchedulerService],
})
export class RecurringTransactionsModule {}
