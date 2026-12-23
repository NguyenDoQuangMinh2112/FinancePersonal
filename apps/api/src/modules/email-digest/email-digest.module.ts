import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EmailDigestController } from './email-digest.controller';
import { EmailDigestSchedulerService } from './email-digest-scheduler.service';
import { EmailDigestService } from './email-digest.service';

/** Milo Email Digest; the notification engine/service come from the global NotificationsModule. */
@Module({
  imports: [AuthModule],
  controllers: [EmailDigestController],
  providers: [EmailDigestService, EmailDigestSchedulerService],
})
export class EmailDigestModule {}
