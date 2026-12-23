import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EventsModule } from '../events/events.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { EventDraftsController } from './event-drafts.controller';
import { EventDraftsService } from './event-drafts.service';

@Module({
  imports: [EventsModule, TransactionsModule, AuthModule],
  controllers: [EventDraftsController],
  providers: [EventDraftsService],
  exports: [EventDraftsService],
})
export class EventDraftsModule {}
