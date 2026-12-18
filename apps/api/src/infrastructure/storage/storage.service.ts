import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AppEnv } from '../../config/env';

/**
 * Private local storage adapter (uploads volume in Docker). Upload/download logic
 * arrives with attachments in Increment 4; Increment 0 provides readiness checks.
 */
@Injectable()
export class StorageService {
  private readonly uploadDir: string;

  constructor(config: ConfigService<AppEnv, true>) {
    this.uploadDir = path.resolve(config.get('UPLOAD_DIR', { infer: true }));
  }

  get rootDir(): string {
    return this.uploadDir;
  }

  async ensureReady(): Promise<void> {
    await mkdir(this.uploadDir, { recursive: true });
  }

  /** Verifies the upload directory exists and can accept a file. */
  async isWritable(): Promise<boolean> {
    const probePath = path.join(this.uploadDir, `.healthcheck-${randomUUID()}`);
    try {
      await mkdir(this.uploadDir, { recursive: true });
      await writeFile(probePath, 'ok', { encoding: 'utf8' });
      await rm(probePath, { force: true });
      return true;
    } catch {
      await rm(probePath, { force: true }).catch(() => undefined);
      return false;
    }
  }
}
