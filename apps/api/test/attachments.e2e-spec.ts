import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX, type AttachmentDto, type CategoryDto } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AttachmentsService } from '../src/modules/attachments/attachments.service';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';

const API = `/${API_PREFIX}`;
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('png-body'),
]);
const PDF = Buffer.from('%PDF-1.7\n% FinMate e2e\n');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);

interface TestUser {
  token: string;
  userId: string;
}

describe('Attachments (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;
  let uploadDir: string;
  let previousUploadDir: string | undefined;

  const server = () => app.getHttpServer();
  const auth = (user: TestUser) => ({ Authorization: `Bearer ${user.token}` });

  async function registerUser(prefix: string): Promise<TestUser> {
    rateLimit.reset();
    const email = `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2)}@finmate.test`;
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({ email, password: 'Password123!', displayName: 'Minh Anh' })
      .expect(201);
    return { token: res.body.accessToken as string, userId: res.body.user.id as string };
  }

  async function createTransaction(user: TestUser): Promise<string> {
    const account = await request(server())
      .post(`${API}/accounts`)
      .set(auth(user))
      .send({ name: 'Ví tiền', type: 'CASH', openingBalance: '1000000' })
      .expect(201);
    const categories = await request(server())
      .get(`${API}/categories`)
      .query({ kind: 'EXPENSE' })
      .set(auth(user))
      .expect(200);
    const res = await request(server())
      .post(`${API}/transactions`)
      .set(auth(user))
      .send({
        type: 'EXPENSE',
        amount: '150000',
        categoryId: (categories.body.data as CategoryDto[])[0]!.id,
        transactionDate: '2026-12-03',
        accountId: account.body.id as string,
        description: 'Ăn trưa',
      })
      .expect(201);
    return res.body.id as string;
  }

  function upload(
    user: TestUser,
    owner: { ownerType: 'TRANSACTION' | 'EVENT'; ownerId: string },
    file: Buffer,
    filename: string,
    contentType: string,
  ) {
    return request(server())
      .post(`${API}/attachments`)
      .set(auth(user))
      .field('ownerType', owner.ownerType)
      .field('ownerId', owner.ownerId)
      .attach('file', file, { filename, contentType });
  }

  const storedFiles = (user: TestUser) =>
    readdir(path.join(uploadDir, user.userId)).catch(() => [] as string[]);

  beforeAll(async () => {
    uploadDir = await mkdtemp(path.join(tmpdir(), 'finmate-attachments-e2e-'));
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
    const moduleRef = await Test.createTestingModule({ imports: [imported.AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix(API_PREFIX);
    await app.init();
    const { RateLimitService: Limiter } = await import('../src/modules/auth/rate-limit.service');
    rateLimit = app.get(Limiter);
  });

  beforeEach(() => {
    rateLimit.reset();
  });

  afterAll(async () => {
    await app?.close();
    if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousUploadDir;
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
  });

  it('uploads, lists, downloads and deletes transaction attachments', async () => {
    const user = await registerUser('attach');
    const owner = { ownerType: 'TRANSACTION' as const, ownerId: await createTransaction(user) };

    const pdf = await upload(user, owner, PDF, 'Hóa đơn tháng 12.PDF', 'application/pdf').expect(
      201,
    );
    expect(pdf.body).toEqual({
      id: expect.any(String),
      originalName: 'Hóa đơn tháng 12.pdf',
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
      ownerType: 'TRANSACTION',
      ownerId: owner.ownerId,
      createdAt: expect.any(String),
    });
    const png = await upload(user, owner, PNG, 'scan', 'image/png').expect(201);
    expect(png.body.originalName).toBe('scan.png');
    expect(await storedFiles(user)).toHaveLength(2);

    const listed = await request(server())
      .get(`${API}/attachments`)
      .query(owner)
      .set(auth(user))
      .expect(200);
    expect((listed.body.data as AttachmentDto[]).map((item) => item.id)).toEqual([
      pdf.body.id,
      png.body.id,
    ]);

    const download = await request(server())
      .get(`${API}/attachments/${pdf.body.id as string}`)
      .set(auth(user))
      .responseType('blob')
      .expect(200);
    expect(download.headers['content-type']).toBe('application/pdf');
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    expect(download.headers['content-disposition']).toMatch(/^attachment; filename="/);
    expect(download.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('Hóa đơn tháng 12.pdf')}`,
    );
    expect(Buffer.compare(download.body as Buffer, PDF)).toBe(0);

    await request(server())
      .delete(`${API}/attachments/${pdf.body.id as string}`)
      .set(auth(user))
      .expect(204);
    expect(await storedFiles(user)).toHaveLength(1);
    await request(server())
      .get(`${API}/attachments/${pdf.body.id as string}`)
      .set(auth(user))
      .expect(404);
    await request(server())
      .delete(`${API}/attachments/${pdf.body.id as string}`)
      .set(auth(user))
      .expect(404);
    const afterDelete = await request(server())
      .get(`${API}/attachments`)
      .query(owner)
      .set(auth(user))
      .expect(200);
    expect((afterDelete.body.data as AttachmentDto[]).map((item) => item.id)).toEqual([
      png.body.id,
    ]);
  });

  it('rejects disallowed, mismatched, empty and oversized files and enforces the per-item limit', async () => {
    const user = await registerUser('attach-rules');
    const owner = { ownerType: 'TRANSACTION' as const, ownerId: await createTransaction(user) };

    const text = await upload(user, owner, Buffer.from('hello'), 'note.txt', 'text/plain').expect(
      422,
    );
    expect(text.body.error.code).toBe('ATTACHMENT_TYPE_NOT_ALLOWED');
    const wrongExtension = await upload(user, owner, PNG, 'scan.html', 'image/png').expect(422);
    expect(wrongExtension.body.error.code).toBe('ATTACHMENT_TYPE_NOT_ALLOWED');

    const spoofed = await upload(user, owner, PDF, 'photo.png', 'image/png').expect(415);
    expect(spoofed.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    const empty = await upload(user, owner, Buffer.alloc(0), 'empty.pdf', 'application/pdf').expect(
      422,
    );
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
    const noFile = await request(server())
      .post(`${API}/attachments`)
      .set(auth(user))
      .field('ownerType', owner.ownerType)
      .field('ownerId', owner.ownerId)
      .expect(422);
    expect(noFile.body.error.code).toBe('VALIDATION_ERROR');
    const badOwner = await upload(
      user,
      { ownerType: 'SHOPPING' as 'EVENT', ownerId: owner.ownerId },
      PNG,
      'a.png',
      'image/png',
    ).expect(422);
    expect(badOwner.body.error.code).toBe('VALIDATION_ERROR');

    const tooLarge = await upload(
      user,
      owner,
      Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]),
      'big.pdf',
      'application/pdf',
    ).expect(413);
    expect(tooLarge.body.error.code).toBe('ATTACHMENT_TOO_LARGE');
    expect(await storedFiles(user)).toHaveLength(0);

    const ids: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const res = await upload(user, owner, PNG, `anh-${index}.png`, 'image/png').expect(201);
      ids.push(res.body.id as string);
    }
    const sixth = await upload(user, owner, PNG, 'anh-5.png', 'image/png').expect(422);
    expect(sixth.body.error.code).toBe('ATTACHMENT_LIMIT_REACHED');
    expect(await storedFiles(user)).toHaveLength(5);

    // Soft-deleted attachments no longer count toward the limit.
    await request(server()).delete(`${API}/attachments/${ids[0]!}`).set(auth(user)).expect(204);
    await upload(user, owner, PNG, 'anh-5.png', 'image/png').expect(201);
  });

  it('answers 404 for another user’s parents and attachments', async () => {
    const owner = await registerUser('attach-owner');
    const intruder = await registerUser('attach-intruder');
    const target = { ownerType: 'TRANSACTION' as const, ownerId: await createTransaction(owner) };
    const uploaded = await upload(owner, target, PNG, 'scan.png', 'image/png').expect(201);
    const id = uploaded.body.id as string;

    expect(
      (await upload(intruder, target, PNG, 'x.png', 'image/png').expect(404)).body.error.code,
    ).toBe('NOT_FOUND');
    await request(server()).get(`${API}/attachments`).query(target).set(auth(intruder)).expect(404);
    await request(server()).get(`${API}/attachments/${id}`).set(auth(intruder)).expect(404);
    await request(server()).delete(`${API}/attachments/${id}`).set(auth(intruder)).expect(404);
    await request(server()).get(`${API}/attachments/${id}`).expect(401);
    await request(server()).get(`${API}/attachments/not-a-uuid`).set(auth(owner)).expect(422);

    expect(await storedFiles(intruder)).toHaveLength(0);
    await request(server()).get(`${API}/attachments/${id}`).set(auth(owner)).expect(200);
  });

  it('attaches files to events and hides them once the event is deleted', async () => {
    const user = await registerUser('attach-event');
    const event = await request(server())
      .post(`${API}/events`)
      .set(auth(user))
      .send({
        title: 'Sinh nhật mẹ',
        startAt: '2027-02-01T10:00:00.000Z',
        endAt: '2027-02-01T12:00:00.000Z',
      })
      .expect(201);
    const owner = { ownerType: 'EVENT' as const, ownerId: event.body.id as string };

    const webp = await upload(user, owner, WEBP, 'thiep.webp', 'image/webp').expect(201);
    expect(webp.body).toMatchObject({ ownerType: 'EVENT', ownerId: owner.ownerId });

    await request(server()).delete(`${API}/events/${owner.ownerId}`).set(auth(user)).expect(204);
    await request(server()).get(`${API}/attachments`).query(owner).set(auth(user)).expect(404);
    await request(server())
      .get(`${API}/attachments/${webp.body.id as string}`)
      .set(auth(user))
      .expect(404);
    await upload(user, owner, PNG, 'late.png', 'image/png').expect(404);

    // The cleanup job soft-deletes the rows of deleted parents, then drops unreferenced files.
    const { AttachmentsService: Service } =
      await import('../src/modules/attachments/attachments.service');
    const cleanup = app.get<AttachmentsService>(Service);
    const result = await cleanup.cleanup(new Date(Date.now() + 25 * 60 * 60 * 1000));
    expect(result.ownersDeleted).toBeGreaterThanOrEqual(1);
    expect(await storedFiles(user)).toHaveLength(0);
  });
});
