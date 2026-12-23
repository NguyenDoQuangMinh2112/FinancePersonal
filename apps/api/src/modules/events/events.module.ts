import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { LlmModule } from '../ai/llm/llm.module';
import { AuthModule } from '../auth/auth.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { CalendarHolidaysController } from './calendar-holidays.controller';
import {
  EventChecklistController,
  EventExpensesController,
  EventScheduleController,
  EventsController,
} from './events.controller';
import { EventsHolidayService } from './events-holiday.service';
import { EventsService } from './events.service';
import { HolidayCatalogService } from './holiday-catalog.service';

@Module({
  imports: [TransactionsModule, AccountsModule, LlmModule, AuthModule],
  controllers: [
    EventsController,
    EventExpensesController,
    EventScheduleController,
    EventChecklistController,
    CalendarHolidaysController,
  ],
  providers: [EventsService, EventsHolidayService, HolidayCatalogService],
  exports: [EventsService, EventsHolidayService, HolidayCatalogService],
})
export class EventsModule {}
