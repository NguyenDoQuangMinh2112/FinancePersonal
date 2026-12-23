import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { EventDraftsController } from './event-drafts.controller';
import { EventDraftsService } from './event-drafts.service';

@Module({
  imports: [EventsModule, TransactionsModule],
  controllers: [EventDraftsController],
  providers: [EventDraftsService],
  exports: [EventDraftsService],
})
export class EventDraftsModule {}
