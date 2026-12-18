import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { StorageService } from '../../infrastructure/storage/storage.service';
import { HealthService } from './health.service';

function createService(options: { dbUp: boolean; storageWritable: boolean }): HealthService {
  const prisma = {
    $queryRaw: options.dbUp
      ? vi.fn().mockResolvedValue([{ '?column?': 1 }])
      : vi.fn().mockRejectedValue(new Error('connection refused')),
  } as unknown as PrismaService;
  const storage = {
    isWritable: vi.fn().mockResolvedValue(options.storageWritable),
  } as unknown as StorageService;
  return new HealthService(prisma, storage);
}

describe('HealthService', () => {
  it('reports ok when the database responds and storage is writable', async () => {
    const service = createService({ dbUp: true, storageWritable: true });

    await expect(service.check()).resolves.toEqual({
      status: 'ok',
      db: 'up',
      storage: 'writable',
      version: '0.1.0',
    });
  });

  it('reports degraded when the database is unreachable', async () => {
    const service = createService({ dbUp: false, storageWritable: true });

    await expect(service.check()).resolves.toEqual({
      status: 'degraded',
      db: 'down',
      storage: 'writable',
      version: '0.1.0',
    });
  });

  it('reports degraded when storage is not writable', async () => {
    const service = createService({ dbUp: true, storageWritable: false });

    await expect(service.check()).resolves.toEqual({
      status: 'degraded',
      db: 'up',
      storage: 'unwritable',
      version: '0.1.0',
    });
  });

  it('reports degraded when both checks fail', async () => {
    const service = createService({ dbUp: false, storageWritable: false });

    await expect(service.check()).resolves.toEqual({
      status: 'degraded',
      db: 'down',
      storage: 'unwritable',
      version: '0.1.0',
    });
  });
});
