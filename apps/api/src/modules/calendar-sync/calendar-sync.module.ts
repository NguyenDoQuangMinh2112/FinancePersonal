import { Module } from '@nestjs/common';
import { CalendarSyncService } from './calendar-sync.service';

/** Imported by AuthModule (registration and birth-date hooks); needs only global providers. */
@Module({
  providers: [CalendarSyncService],
  exports: [CalendarSyncService],
})
export class CalendarSyncModule {}
