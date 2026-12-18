import { Injectable } from '@nestjs/common';
import { APP_VERSION } from '@coupleos/contracts';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import type { HealthResponse } from './health.types';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async check(): Promise<HealthResponse> {
    const [db, storageWritable] = await Promise.all([this.checkDb(), this.storage.isWritable()]);
    const healthy = db === 'up' && storageWritable;
    return {
      status: healthy ? 'ok' : 'degraded',
      db,
      storage: storageWritable ? 'writable' : 'unwritable',
      version: APP_VERSION,
    };
  }

  private async checkDb(): Promise<'up' | 'down'> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return 'up';
    } catch {
      return 'down';
    }
  }
}
