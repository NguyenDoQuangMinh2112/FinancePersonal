import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailDigestService } from './email-digest.service';

/**
 * Email Digest job every SCHEDULER_INTERVAL_MINUTES (default 15), same shape as the notification
 * scheduler; off under NODE_ENV=test. Late ticks only delay a digest: every due period is sent.
 */
@Injectable()
export class EmailDigestSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailDigestSchedulerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly digests: EmailDigestService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>('NODE_ENV') === 'test') return;
    const minutes = this.config.get<number>('SCHEDULER_INTERVAL_MINUTES') ?? 15;
    this.timer = setInterval(() => void this.tick(), minutes * 60_000);
    this.timer.unref?.();
  }

  /** A tick that is still running makes the next one a no-op. */
  async tick(now?: Date): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.digests.runDueDigests(now);
    } catch (error) {
      this.logger.error(
        `Email digest run failed: ${error instanceof Error ? error.name : 'unknown error'}`,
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
}
