import { Module } from '@nestjs/common';
import { ActivityController } from './activity.controller';
import { ActivityFeedService } from './activity.service';

@Module({
  controllers: [ActivityController],
  providers: [ActivityFeedService],
  exports: [ActivityFeedService],
})
export class ActivityModule {}
