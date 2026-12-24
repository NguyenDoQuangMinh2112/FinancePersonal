import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { localDateOf, todayInTimeZone } from '../src/common/date';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';
import {
  autoBirthdayEvents,
  autoHolidayEvents,
  CalendarSyncService,
} from '../src/modules/calendar-sync/calendar-sync.service';

const API = `/${API_PREFIX}`;
const TIMEZONE = 'Asia/Ho_Chi_Minh';

interface EventRow {
  id: string;
  title: string;
  category: string;
  startAt: string;
  allDay: boolean;
  status: string;
  reminderMinutesBefore: number | null;
  holidayKey: string | null;
}

describe('Calendar auto-sync: holidays and the birthday (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;
  let calendarSync: CalendarSyncService;
  let uploadDir: string;
  let previousUploadDir: string | undefined;
  let counter = 0;

  const server = () => app.getHttpServer();
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function registerUser(): Promise<{ token: string; userId: string }> {
    rateLimit.reset();
    counter += 1;
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({
        email: `sync.${counter}.${Date.now()}@finmate.test`,
        password: 'Password123!',
        displayName: 'Minh Anh',
      })
      .expect(201);
    return { token: res.body.accessToken as string, userId: res.body.user.id as string };
  }

  async function listEvents(token: string): Promise<EventRow[]> {
    // The list defaults to the current month; the sync fills a whole year ahead.
    const res = await request(server())
      .get(`${API}/events`)
      .query({ from: '2000-01-01T00:00:00.000Z', to: '2100-01-01T00:00:00.000Z' })
      .set(auth(token))
      .expect(200);
    return res.body.data as EventRow[];
  }

  async function birthdayEvents(token: string): Promise<EventRow[]> {
    return (await listEvents(token)).filter((event) => event.category === 'BIRTHDAY');
  }

  function patchBirthDate(token: string, birthDate: unknown) {
    return request(server()).patch(`${API}/users/me`).set(auth(token)).send({ birthDate });
  }

  beforeAll(async () => {
    uploadDir = await mkdtemp(path.join(tmpdir(), 'finmate-sync-e2e-'));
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
    calendarSync = app.get(CalendarSyncService);
  });

  afterAll(async () => {
    await app?.close();
    if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousUploadDir;
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
  });

  it('adds the holidays once, links them to the planner and never re-adds a deleted one', async () => {
    const user = await registerUser();
    const other = await registerUser();
    // Under NODE_ENV=test registration does not sync by itself.
    expect(await listEvents(user.token)).toEqual([]);

    const expected = autoHolidayEvents(todayInTimeZone(TIMEZONE));
    expect(await calendarSync.syncUser(user.userId)).toBe(expected.length);
    const events = await listEvents(user.token);
    expect(events.map((event) => event.holidayKey).sort()).toEqual(
      expected.map((event) => event.key).sort(),
    );
    for (const event of events) {
      const wanted = expected.find((entry) => entry.key === event.holidayKey);
      expect(event).toMatchObject({
        title: wanted?.name,
        category: wanted?.category,
        allDay: true,
        status: 'PLANNED',
        reminderMinutesBefore: 1440,
      });
      expect(localDateOf(new Date(event.startAt), TIMEZONE)).toBe(wanted?.startDate);
    }
    // Scoped to the user.
    expect(await listEvents(other.token)).toEqual([]);

    // Idempotent.
    expect(await calendarSync.syncUser(user.userId)).toBe(0);

    // Every planner card in the window now points at its event.
    const upcoming = await request(server())
      .get(`${API}/events/upcoming-holidays?days=365`)
      .set(auth(user.token))
      .expect(200);
    const ids = new Set(events.map((event) => event.id));
    for (const holiday of upcoming.body.data as Array<{ isAdded: boolean; eventId: string }>) {
      expect(holiday.isAdded).toBe(true);
      expect(ids.has(holiday.eventId)).toBe(true);
    }

    // A deleted holiday stays deleted.
    const removed = events[0]!;
    await request(server()).delete(`${API}/events/${removed.id}`).set(auth(user.token)).expect(204);
    expect(await calendarSync.syncUser(user.userId)).toBe(0);
    expect((await listEvents(user.token)).map((event) => event.id)).not.toContain(removed.id);
    expect(await listEvents(user.token)).toHaveLength(events.length - 1);
  });

  it('validates the birth date and keeps "Sinh nhật của bạn" in the calendar', async () => {
    const user = await registerUser();
    const today = todayInTimeZone(TIMEZONE);
    const year = Number(today.slice(0, 4));

    for (const invalid of [
      `${year + 1}-01-01`,
      `${year - 5}-06-15`,
      '1800-01-01',
      '2001-02-29',
      '15/03/1995',
      '',
    ]) {
      const res = await patchBirthDate(user.token, invalid).expect(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(await birthdayEvents(user.token)).toEqual([]);

    const saved = await patchBirthDate(user.token, '1995-03-15').expect(200);
    expect(saved.body.user.birthDate).toBe('1995-03-15');
    const me = await request(server()).get(`${API}/auth/me`).set(auth(user.token)).expect(200);
    expect(me.body.user.birthDate).toBe('1995-03-15');

    const expectBirthdays = async (birthDate: string): Promise<EventRow[]> => {
      const rows = await birthdayEvents(user.token);
      const wanted = autoBirthdayEvents(today, birthDate);
      expect(rows.map((row) => row.holidayKey).sort()).toEqual(wanted.map((row) => row.key).sort());
      for (const row of rows) {
        expect(row).toMatchObject({
          title: 'Sinh nhật của bạn',
          allDay: true,
          reminderMinutesBefore: 1440,
        });
        expect(wanted.map((entry) => entry.startDate)).toContain(
          localDateOf(new Date(row.startAt), TIMEZONE),
        );
      }
      return rows;
    };
    const first = await expectBirthdays('1995-03-15');
    expect(first.length).toBeGreaterThan(0);

    // Saving the same date changes nothing.
    await patchBirthDate(user.token, '1995-03-15').expect(200);
    expect((await birthdayEvents(user.token)).map((row) => row.id)).toEqual(
      first.map((row) => row.id),
    );

    // A new date moves the upcoming birthday.
    await patchBirthDate(user.token, '1995-10-02').expect(200);
    const moved = await expectBirthdays('1995-10-02');
    expect(moved.map((row) => row.id)).not.toContain(first[0]!.id);

    // Clearing it removes the upcoming birthday.
    const cleared = await patchBirthDate(user.token, null).expect(200);
    expect(cleared.body.user.birthDate).toBeNull();
    expect(await birthdayEvents(user.token)).toEqual([]);

    // A birthday the user deleted is not added back by the daily sync.
    await patchBirthDate(user.token, '1995-03-15').expect(200);
    for (const row of await expectBirthdays('1995-03-15')) {
      await request(server()).delete(`${API}/events/${row.id}`).set(auth(user.token)).expect(204);
    }
    await calendarSync.syncUser(user.userId);
    expect(await birthdayEvents(user.token)).toEqual([]);
  });
});
