import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  birthdayInYear,
  HOLIDAY_DEFAULT_REMINDER_MINUTES,
  type EventCategory,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { addDaysToDateOnly, formatDateOnly, todayInTimeZone } from '../../common/date';
import { allDayBounds, holidayCatalogForYear } from '../../domain/events/holiday-catalog';
import { isEquivalentHolidayTitle, upcomingHolidays } from '../../domain/events/vn-holidays';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { addedHolidayEvents } from '../events/holiday-catalog.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Milo keeps this many days of holidays (and the birthday) in the calendar ahead of today. */
export const AUTO_EVENTS_WINDOW_DAYS = 365;
export const BIRTHDAY_EVENT_TITLE = 'Sinh nhật của bạn';
const BIRTHDAY_KEY_PREFIX = 'birthday-';

/** One event Milo keeps in the calendar; `key` is stored as the event's `holidayKey`. */
export interface AutoEvent {
  key: string;
  name: string;
  description: string | null;
  category: EventCategory;
  startDate: string;
  endDate: string;
}

interface SyncUser {
  id: string;
  timezone: string;
  birthDate: Date | null;
}

/**
 * The D20 catalog holidays plus the planner's extra occasions (Đêm Giáng sinh, Giao thừa, …)
 * that are not over yet and start within the window. Pure: same input, same list.
 */
export function autoHolidayEvents(today: string): AutoEvent[] {
  const until = addDaysToDateOnly(today, AUTO_EVENTS_WINDOW_DAYS);
  const year = Number(today.slice(0, 4));
  const catalog = [year, year + 1]
    .flatMap((candidate) => holidayCatalogForYear(candidate) ?? [])
    .filter((holiday) => holiday.endDate >= today && holiday.startDate <= until);
  const extras = upcomingHolidays({ fromDate: today, days: AUTO_EVENTS_WINDOW_DAYS }).filter(
    (holiday) =>
      !catalog.some(
        (entry) =>
          entry.startDate <= holiday.date &&
          holiday.date <= entry.endDate &&
          isEquivalentHolidayTitle(entry.name, holiday.title),
      ),
  );
  return [
    ...catalog.map((holiday) => ({
      key: holiday.key,
      name: holiday.name,
      description: holiday.description,
      category: 'HOLIDAY' as const,
      startDate: holiday.startDate,
      endDate: holiday.endDate,
    })),
    ...extras.map((holiday) => ({
      key: holiday.key,
      // Planner titles end with the year ("Halloween 2027"); calendar titles do not.
      name: holiday.title.replace(/\s+\d{4}$/, ''),
      description: null,
      category: holiday.category,
      startDate: holiday.date,
      endDate: holiday.date,
    })),
  ];
}

/** The user's birthday occurrences from today through the window (one, or two at the edge). */
export function autoBirthdayEvents(today: string, birthDate: string): AutoEvent[] {
  const until = addDaysToDateOnly(today, AUTO_EVENTS_WINDOW_DAYS);
  const year = Number(today.slice(0, 4));
  return [year, year + 1]
    .map((candidate) => birthdayInYear(birthDate, candidate))
    .filter((date) => date >= today && date <= until)
    .map((date) => ({
      key: `${BIRTHDAY_KEY_PREFIX}${date.slice(0, 4)}`,
      name: BIRTHDAY_EVENT_TITLE,
      description: 'Milo tự thêm từ ngày sinh trong hồ sơ của bạn.',
      category: 'BIRTHDAY' as const,
      startDate: date,
      endDate: date,
    }));
}

/**
 * Keeps Vietnamese holidays and the user's birthday in the calendar without the user adding
 * them: once at boot (so a deploy picks up every account), every 24 h after (a multiple of the
 * hourly job, so Neon wakes no extra time), right after registration and when the birth date
 * changes. An event the user deleted keeps its key and is never added again.
 */
@Injectable()
export class CalendarSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CalendarSyncService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly automatic: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    config: ConfigService,
  ) {
    // Tests call syncUser/syncAll with a fixed clock instead (same rule as the other schedulers).
    this.automatic = config.get<string>('NODE_ENV') !== 'test';
  }

  onModuleInit(): void {
    if (!this.automatic) return;
    void this.syncAllSafely();
    this.timer = setInterval(() => void this.syncAllSafely(), DAY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Fire-and-forget sync for a new account. */
  syncUserInBackground(userId: string): void {
    if (!this.automatic) return;
    void this.syncUser(userId).catch((error: unknown) => {
      this.logger.error(`Calendar sync for a new account failed: ${errorMessage(error)}`);
    });
  }

  async syncAll(now = new Date()): Promise<number> {
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null },
      select: { id: true, timezone: true, birthDate: true },
    });
    let created = 0;
    for (const user of users) {
      try {
        created += await this.syncFor(user, now, true);
      } catch (error) {
        this.logger.error(`Calendar sync failed for an account: ${errorMessage(error)}`);
      }
    }
    return created;
  }

  /** Adds the user's missing holidays and birthdays; returns how many events were created. */
  async syncUser(userId: string, now = new Date()): Promise<number> {
    const user = await this.findUser(userId);
    return user ? this.syncFor(user, now, true) : 0;
  }

  /** Birthday-only sync, run after the profile's birth date changes. */
  async syncBirthdays(userId: string, now = new Date()): Promise<number> {
    const user = await this.findUser(userId);
    return user ? this.syncFor(user, now, false) : 0;
  }

  /**
   * Inside the profile update's transaction when the birth date changes or is cleared: drops the
   * auto birthday events that have not ended yet, clearing their key so the new date can reuse it
   * (only a user's own delete keeps the key).
   */
  async removeUpcomingBirthdays(tx: Prisma.TransactionClient, userId: string, now: Date) {
    await tx.event.updateMany({
      where: {
        userId,
        deletedAt: null,
        holidayKey: { startsWith: BIRTHDAY_KEY_PREFIX },
        endAt: { gt: now },
      },
      data: { deletedAt: now, holidayKey: null },
    });
  }

  private findUser(userId: string): Promise<SyncUser | null> {
    return this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, timezone: true, birthDate: true },
    });
  }

  private async syncFor(user: SyncUser, now: Date, withHolidays: boolean): Promise<number> {
    const today = todayInTimeZone(user.timezone, now);
    const birthDate = formatDateOnly(user.birthDate);
    const wanted = [
      ...(withHolidays ? autoHolidayEvents(today) : []),
      ...(birthDate ? autoBirthdayEvents(today, birthDate) : []),
    ];
    if (wanted.length === 0) return 0;

    const run = () =>
      this.prisma.$transaction(async (tx) => {
        const keys = wanted.map((event) => event.key);
        // Deleted rows count too: an event the user removed must stay removed.
        const keyed = await tx.event.findMany({
          where: { userId: user.id, holidayKey: { in: keys } },
          select: { holidayKey: true },
        });
        const present = new Set(keyed.map((row) => row.holidayKey));
        const added = await addedHolidayEvents(tx, user.id, wanted, user.timezone);
        const rows = wanted
          .filter((event) => !present.has(event.key) && !added.has(event.key))
          .map((event) => ({
            id: randomUUID(),
            userId: user.id,
            title: event.name,
            description: event.description,
            category: event.category,
            ...allDayBounds(event.startDate, event.endDate, user.timezone),
            allDay: true,
            status: 'PLANNED' as const,
            reminderMinutesBefore: HOLIDAY_DEFAULT_REMINDER_MINUTES,
            notes: null,
            holidayKey: event.key,
          }));
        if (rows.length === 0) return 0;
        await tx.event.createMany({ data: rows });
        await this.activity.log(tx, {
          userId: user.id,
          action: 'calendar.auto_events_added',
          entityType: 'event',
          entityId: rows.length === 1 ? (rows[0]?.id ?? null) : null,
          summary: `Milo added ${rows.length} event${rows.length === 1 ? '' : 's'} to the calendar`,
          metadata: {
            keys: rows.map((row) => row.holidayKey),
            eventIds: rows.map((row) => row.id),
          },
        });
        return rows.length;
      });
    // A concurrent sync that won the partial unique index (P2002): re-run once to skip its rows.
    return run().catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return run();
      }
      throw error;
    });
  }

  private async syncAllSafely(): Promise<void> {
    try {
      const created = await this.syncAll();
      if (created > 0) this.logger.log(`Calendar sync added ${created} events`);
    } catch (error) {
      this.logger.error(`Calendar sync run failed: ${errorMessage(error)}`);
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
