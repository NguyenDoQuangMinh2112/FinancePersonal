import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';

const API = `/${API_PREFIX}`;

describe('D20 holiday catalog + assistant event drafts (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;
  let uploadDir: string;
  let previousUploadDir: string | undefined;
  let counter = 0;

  const server = () => app.getHttpServer();
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function registerUser(): Promise<string> {
    rateLimit.reset();
    counter += 1;
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({
        email: `d20.${counter}.${Date.now()}@finmate.test`,
        password: 'Password123!',
        displayName: 'Minh Anh',
      })
      .expect(201);
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    uploadDir = await mkdtemp(path.join(tmpdir(), 'finmate-d20-e2e-'));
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

  afterAll(async () => {
    await app?.close();
    if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousUploadDir;
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
  });

  it('lists the deterministic catalog and imports holidays without duplicates', async () => {
    await request(server()).get(`${API}/calendar/holidays`).expect(401);
    const token = await registerUser();
    const other = await registerUser();

    const catalog = await request(server())
      .get(`${API}/calendar/holidays?year=2027`)
      .set(auth(token))
      .expect(200);
    expect(catalog.body.year).toBe(2027);
    const tet = catalog.body.data.find(
      (holiday: { key: string }) => holiday.key === 'vn-tet-nguyen-dan-2027',
    );
    expect(tet).toMatchObject({
      startDate: '2027-02-06',
      calendarBasis: 'LUNAR',
      lunarDate: { day: 1, month: 1, isLeapMonth: false },
      alreadyAdded: false,
      eventId: null,
    });

    const badYear = await request(server())
      .get(`${API}/calendar/holidays?year=1999`)
      .set(auth(token))
      .expect(422);
    expect(badYear.body.error.code).toBe('HOLIDAY_KEY_INVALID');

    const invalid = await request(server())
      .post(`${API}/calendar/holidays/import`)
      .set(auth(token))
      .send({ keys: ['vn-tet-nguyen-dan-2027', 'vn-khong-co-2027'] })
      .expect(422);
    expect(invalid.body.error).toMatchObject({
      code: 'HOLIDAY_KEY_INVALID',
      details: { invalidKeys: ['vn-khong-co-2027'] },
    });

    const duplicateKeys = await request(server())
      .post(`${API}/calendar/holidays/import`)
      .set(auth(token))
      .send({ keys: ['vn-quoc-khanh-2027', 'vn-quoc-khanh-2027'] })
      .expect(422);
    expect(duplicateKeys.body.error.code).toBe('VALIDATION_ERROR');

    const imported = await request(server())
      .post(`${API}/calendar/holidays/import`)
      .set(auth(token))
      .send({ keys: ['vn-tet-nguyen-dan-2027', 'vn-quoc-khanh-2027'] })
      .expect(201);
    expect(imported.body.reminderMinutesBefore).toBe(1440);
    expect(imported.body.skipped).toEqual([]);
    expect(imported.body.created).toHaveLength(2);
    const tetEvent = imported.body.created.find(
      (event: { holidayKey: string }) => event.holidayKey === 'vn-tet-nguyen-dan-2027',
    );
    expect(tetEvent).toMatchObject({
      title: 'Tết Nguyên Đán',
      category: 'HOLIDAY',
      allDay: true,
      startAt: '2027-02-05T17:00:00.000Z',
      endAt: '2027-02-08T17:00:00.000Z',
    });

    const again = await request(server())
      .post(`${API}/calendar/holidays/import`)
      .set(auth(token))
      .send({ keys: ['vn-tet-nguyen-dan-2027'] })
      .expect(409);
    expect(again.body.error).toMatchObject({
      code: 'HOLIDAY_ALREADY_ADDED',
      details: { holidayKey: 'vn-tet-nguyen-dan-2027', eventId: tetEvent.id },
    });

    const all = await request(server())
      .post(`${API}/calendar/holidays/import`)
      .set(auth(token))
      .send({ year: 2027, all: true, reminderMinutesBefore: null })
      .expect(201);
    expect(all.body.skipped.map((entry: { key: string }) => entry.key).sort()).toEqual([
      'vn-quoc-khanh-2027',
      'vn-tet-nguyen-dan-2027',
    ]);
    expect(all.body.created.length).toBe(catalog.body.data.length - 2);
    expect(all.body.reminderMinutesBefore).toBeNull();

    // A deleted imported holiday no longer blocks re-import.
    await request(server()).delete(`${API}/events/${tetEvent.id}`).set(auth(token)).expect(204);
    await request(server())
      .post(`${API}/calendar/holidays/import`)
      .set(auth(token))
      .send({ keys: ['vn-tet-nguyen-dan-2027'] })
      .expect(201);

    // Another user's catalog is unaffected.
    const otherCatalog = await request(server())
      .get(`${API}/calendar/holidays?year=2027`)
      .set(auth(other))
      .expect(200);
    expect(
      otherCatalog.body.data.every((holiday: { alreadyAdded: boolean }) => !holiday.alreadyAdded),
    ).toBe(true);
  });

  it('drafts, edits and confirms exactly one event; repeat/foreign/invalid actions are refused', async () => {
    const token = await registerUser();
    const other = await registerUser();

    const created = await request(server())
      .post(`${API}/assistant/event-drafts`)
      .set(auth(token))
      .send({ text: 'thêm Tết Dương lịch 2028, nhắc trước 1 tuần' })
      .expect(201);
    const draft = created.body;
    expect(draft).toMatchObject({
      status: 'PENDING',
      provider: 'rules',
      title: 'Tết Dương lịch',
      category: 'HOLIDAY',
      allDay: true,
      reminderMinutesBefore: 10080,
      holidayKey: 'vn-tet-duong-lich-2028',
      needsReview: false,
      createdEventId: null,
    });

    const list = await request(server())
      .get(`${API}/assistant/event-drafts?status=PENDING`)
      .set(auth(token))
      .expect(200);
    expect(list.body.data.map((item: { id: string }) => item.id)).toContain(draft.id);
    expect(list.body.meta).toMatchObject({ page: 1, total: 1 });

    await request(server())
      .get(`${API}/assistant/event-drafts/${draft.id}`)
      .set(auth(other))
      .expect(404);
    await request(server())
      .post(`${API}/assistant/event-drafts/${draft.id}/confirm`)
      .set(auth(other))
      .expect(404);

    await request(server())
      .patch(`${API}/assistant/event-drafts/${draft.id}`)
      .set(auth(token))
      .send({ notes: 'Về quê ăn Tết' })
      .expect(200);

    // Concurrent confirms: exactly one wins and exactly one event exists.
    const results = await Promise.all([
      request(server()).post(`${API}/assistant/event-drafts/${draft.id}/confirm`).set(auth(token)),
      request(server()).post(`${API}/assistant/event-drafts/${draft.id}/confirm`).set(auth(token)),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    const confirmed = results.find((res) => res.status === 200)?.body;
    expect(confirmed.draft).toMatchObject({
      status: 'CONFIRMED',
      createdEventId: confirmed.event.id,
    });
    expect(confirmed.event).toMatchObject({
      holidayKey: 'vn-tet-duong-lich-2028',
      status: 'PLANNED',
      notes: 'Về quê ăn Tết',
    });
    const events = await request(server())
      .get(`${API}/events?from=2027-12-01T00:00:00.000Z&to=2028-01-31T00:00:00.000Z`)
      .set(auth(token))
      .expect(200);
    expect(
      events.body.data.filter(
        (event: { holidayKey: string | null }) => event.holidayKey === 'vn-tet-duong-lich-2028',
      ),
    ).toHaveLength(1);

    const discardConfirmed = await request(server())
      .delete(`${API}/assistant/event-drafts/${draft.id}`)
      .set(auth(token))
      .expect(409);
    expect(discardConfirmed.body.error.code).toBe('EVENT_DRAFT_NOT_PENDING');

    // The same holiday again: confirm is refused, nothing is duplicated.
    const duplicate = await request(server())
      .post(`${API}/assistant/event-drafts`)
      .set(auth(token))
      .send({ text: 'thêm Tết Dương lịch 2028' })
      .expect(201);
    const duplicateConfirm = await request(server())
      .post(`${API}/assistant/event-drafts/${duplicate.body.id}/confirm`)
      .set(auth(token))
      .expect(409);
    expect(duplicateConfirm.body.error).toMatchObject({
      code: 'HOLIDAY_ALREADY_ADDED',
      details: { holidayKey: 'vn-tet-duong-lich-2028', eventId: confirmed.event.id },
    });

    // An unresolved date is never guessed and cannot be confirmed as-is.
    const vague = await request(server())
      .post(`${API}/assistant/event-drafts`)
      .set(auth(token))
      .send({ text: 'đi khám răng' })
      .expect(201);
    expect(vague.body).toMatchObject({ startAt: null, endAt: null, needsReview: true });
    expect(vague.body.warnings).toContain('DATE_UNRESOLVED');
    const invalid = await request(server())
      .post(`${API}/assistant/event-drafts/${vague.body.id}/confirm`)
      .set(auth(token))
      .expect(422);
    expect(invalid.body.error.code).toBe('EVENT_DRAFT_INVALID');

    await request(server())
      .delete(`${API}/assistant/event-drafts/${vague.body.id}`)
      .set(auth(token))
      .expect(204);
    await request(server())
      .delete(`${API}/assistant/event-drafts/${vague.body.id}`)
      .set(auth(token))
      .expect(204);
    const edited = await request(server())
      .patch(`${API}/assistant/event-drafts/${vague.body.id}`)
      .set(auth(token))
      .send({ title: 'Khám răng' })
      .expect(409);
    expect(edited.body.error.code).toBe('EVENT_DRAFT_NOT_PENDING');
  });
});
