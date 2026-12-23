import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AppEnv } from '../../config/env';

/**
 * Private local storage adapter (uploads volume in Docker). Files live outside
 * the web root under `{UPLOAD_DIR}/{key}`; keys are generated server-side.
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

  /** Absolute path of a key; refuses any key that would resolve outside UPLOAD_DIR. */
  pathFor(key: string): string {
    const resolved = path.resolve(this.uploadDir, key);
    if (!resolved.startsWith(this.uploadDir + path.sep)) {
      throw new Error('Storage key resolves outside the upload directory.');
    }
    return resolved;
  }

  async write(key: string, data: Uint8Array): Promise<void> {
    const target = this.pathFor(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data, { flag: 'wx' });
  }

  read(key: string): Promise<Buffer> {
    return readFile(this.pathFor(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  /** Every `{dir}/{file}` key under the root with its modification time. */
  async listKeys(): Promise<Array<{ key: string; modifiedAt: Date }>> {
    const keys: Array<{ key: string; modifiedAt: Date }> = [];
    const dirs = await readdir(this.uploadDir, { withFileTypes: true }).catch(() => []);
    for (const dir of dirs) {
      if (!dir.isDirectory()) continue;
      const files = await readdir(path.join(this.uploadDir, dir.name), { withFileTypes: true });
      for (const file of files) {
        if (!file.isFile()) continue;
        const key = `${dir.name}/${file.name}`;
        keys.push({ key, modifiedAt: (await stat(this.pathFor(key))).mtime });
      }
    }
    return keys;
  }
}
