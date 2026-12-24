import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

describe('GET /api/v1/health (e2e)', () => {
  let app: INestApplication;
  let appModule: Awaited<typeof import('../src/app.module')>['AppModule'];
  let uploadDir: string;
  let previousUploadDir: string | undefined;

  beforeAll(async () => {
    uploadDir = await mkdtemp(path.join(tmpdir(), 'finmate-health-'));
    previousUploadDir = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = uploadDir;
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ?? 'test-only-secret-finmate-0123456789abcdef';
    process.env.WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:8080';
    process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? 'false';
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL must be set to run API e2e tests');
    }

    const imported = await import('../src/app.module');
    appModule = imported.AppModule;
    const moduleRef = await Test.createTestingModule({ imports: [appModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix(API_PREFIX);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    if (previousUploadDir === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = previousUploadDir;
    }
    if (uploadDir) {
      await rm(uploadDir, { recursive: true, force: true });
    }
  });

  it('returns 200 with db up and writable storage, without authentication', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    expect(res.body).toEqual({
      status: 'ok',
      db: 'up',
      storage: 'writable',
      version: '0.1.0',
    });
  });

  it('exposes only the documented health fields', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    expect(Object.keys(res.body).sort()).toEqual(['db', 'status', 'storage', 'version']);
  });

  it('returns 503 degraded when the database check fails, while /health/live stays up without querying it', async () => {
    const { PrismaService } = await import('../src/infrastructure/prisma/prisma.service');
    const failingPrisma = {
      $queryRaw: vi.fn().mockRejectedValue(new Error('connection refused')),
    };
    const moduleRef = await Test.createTestingModule({ imports: [appModule] })
      .overrideProvider(PrismaService)
      .useValue(failingPrisma)
      .compile();
    const degradedApp = moduleRef.createNestApplication();
    degradedApp.setGlobalPrefix(API_PREFIX);
    await degradedApp.init();

    try {
      const res = await request(degradedApp.getHttpServer()).get('/api/v1/health').expect(503);
      expect(res.body).toEqual({
        status: 'degraded',
        db: 'down',
        storage: 'writable',
        version: '0.1.0',
      });

      // Uptime pings hit /health/live, so it must never wake the database (Neon scale-to-zero).
      const queriesSoFar = failingPrisma.$queryRaw.mock.calls.length;
      await request(degradedApp.getHttpServer())
        .get('/api/v1/health/live')
        .expect(200, { status: 'ok' });
      expect(failingPrisma.$queryRaw).toHaveBeenCalledTimes(queriesSoFar);
    } finally {
      await degradedApp.close();
    }
  });
});
