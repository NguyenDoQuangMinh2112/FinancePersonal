import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationEngineService } from './notification-engine.service';

/**
 * Deterministic notification job, every SCHEDULER_INTERVAL_MINUTES (default 5): event reminders,
 * shopping due, goal deadlines, bounded delivery retries and clean-up (60-day notifications,
 * expired Zalo states, event-draft expiry + 30-day purge, expired Milo memories).
 */
@Injectable()
export class NotificationSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationSchedulerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly engine: NotificationEngineService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => void this.tick(), this.engine.schedulerIntervalMs());
    this.timer.unref?.();
  }

  /** One scheduler tick; a tick that is still running makes the next one a no-op. */
  async tick(now?: Date): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.runNow(now);
    } catch (error) {
      this.logger.error(
        `Notification scheduler run failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    } finally {
      this.running = false;
    }
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  runNow(now?: Date): ReturnType<NotificationEngineService['runScheduledJobs']> {
    return this.engine.runScheduledJobs(now);
  }
}
