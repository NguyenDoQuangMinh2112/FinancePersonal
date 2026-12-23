import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationEngineService } from './notification-engine.service';
import { NotificationProvidersService } from './notification-providers.service';
import { NotificationSchedulerService } from './notification-scheduler.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [
    NotificationEngineService,
    NotificationProvidersService,
    NotificationsService,
    NotificationSchedulerService,
  ],
  exports: [NotificationEngineService, NotificationsService],
})
export class NotificationsModule {}
