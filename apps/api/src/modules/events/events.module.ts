import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { LlmModule } from '../ai/llm/llm.module';
import { TransactionsModule } from '../transactions/transactions.module';
import {
  EventChecklistController,
  EventExpensesController,
  EventScheduleController,
  EventsController,
} from './events.controller';
import { EventsHolidayService } from './events-holiday.service';
import { EventsService } from './events.service';

@Module({
  imports: [TransactionsModule, AccountsModule, LlmModule],
  controllers: [
    EventsController,
    EventExpensesController,
    EventScheduleController,
    EventChecklistController,
  ],
  providers: [EventsService, EventsHolidayService],
  exports: [EventsService, EventsHolidayService],
})
export class EventsModule {}
