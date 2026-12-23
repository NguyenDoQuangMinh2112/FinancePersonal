import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppEnv } from '../../config/env';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  let root: string;
  let storage: StorageService;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'finmate-storage-'));
    storage = new StorageService({ get: () => root } as unknown as ConfigService<AppEnv, true>);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('refuses keys that resolve outside the upload directory', () => {
    expect(() => storage.pathFor('../escape')).toThrow();
    expect(() => storage.pathFor('user/../../escape')).toThrow();
    expect(() => storage.pathFor(path.resolve(root, '..', 'abs'))).toThrow();
    expect(() => storage.pathFor('')).toThrow();
    expect(storage.pathFor('user-1/file-1')).toBe(path.join(root, 'user-1', 'file-1'));
  });

  it('writes, lists, reads and removes a key without overwriting', async () => {
    await storage.write('user-1/file-1', Buffer.from('%PDF-1.7'));
    await expect(storage.write('user-1/file-1', Buffer.from('x'))).rejects.toThrow();
    expect((await storage.read('user-1/file-1')).toString()).toBe('%PDF-1.7');
    expect((await storage.listKeys()).map((file) => file.key)).toEqual(['user-1/file-1']);

    await storage.remove('user-1/file-1');
    await expect(storage.read('user-1/file-1')).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(storage.remove('user-1/file-1')).resolves.toBeUndefined();
  });
});
