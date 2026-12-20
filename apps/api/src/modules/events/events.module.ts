import { Module } from '@nestjs/common';
import { TransactionsModule } from '../transactions/transactions.module';
import {
  EventChecklistController,
  EventExpensesController,
  EventScheduleController,
  EventsController,
} from './events.controller';
import { EventsService } from './events.service';

@Module({
  imports: [TransactionsModule],
  controllers: [
    EventsController,
    EventExpensesController,
    EventScheduleController,
    EventChecklistController,
  ],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
