import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  HOLIDAY_CATALOG_MAX_YEAR,
  HOLIDAY_CATALOG_MIN_YEAR,
  HOLIDAY_DEFAULT_REMINDER_MINUTES,
  type HolidayCatalogQuery,
  type HolidayCatalogResponse,
  type HolidayDto,
  type HolidayImportInput,
  type HolidayImportResponse,
  type HolidayImportSkippedDto,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { conflict, unprocessable, type ApiError } from '../../common/api-error';
import { addDaysToDateOnly, dateOnlyToUtc, localDateOf, todayInTimeZone } from '../../common/date';
import {
  allDayBounds,
  findCatalogHoliday,
  HOLIDAY_CATALOG_VERSION,
  holidayCatalogForYear,
  type CatalogHoliday,
} from '../../domain/events/holiday-catalog';
import { isEquivalentHolidayTitle } from '../../domain/events/vn-holidays';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { TransactionsService } from '../transactions/transactions.service';
import { EventsService } from './events.service';

type EventReader = Pick<Prisma.TransactionClient, 'event'>;

/** D20 Vietnamese holiday catalog (API §9.4): read-only list + import as HOLIDAY events. */
@Injectable()
export class HolidayCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly transactions: TransactionsService,
    private readonly events: EventsService,
  ) {}

  async list(userId: string, query: HolidayCatalogQuery): Promise<HolidayCatalogResponse> {
    const timezone = await this.transactions.requireUserTimezone(userId);
    const year = query.year ?? Number(todayInTimeZone(timezone).slice(0, 4));
    const catalog = holidayCatalogForYear(year);
    if (!catalog) throw invalidYear(year);
    const added = await addedHolidayEvents(this.prisma, userId, catalog, timezone);
    return {
      year,
      catalogVersion: HOLIDAY_CATALOG_VERSION,
      data: catalog.map((holiday) => toHolidayDto(holiday, added.get(holiday.key) ?? null)),
    };
  }

  // shortcut: no 20/min rate limit yet (RateLimitService only exposes auth buckets), add one when it grows a generic consume().
  async import(userId: string, input: HolidayImportInput): Promise<HolidayImportResponse> {
    const holidays = resolveImportRequest(input);
    const reminderMinutesBefore =
      input.reminderMinutesBefore === undefined
        ? HOLIDAY_DEFAULT_REMINDER_MINUTES
        : input.reminderMinutesBefore;
    const timezone = await this.transactions.requireUserTimezone(userId);

    const run = () =>
      this.prisma.$transaction(async (tx) => {
        const existing = await addedHolidayEvents(tx, userId, holidays, timezone);
        const skipped: HolidayImportSkippedDto[] = [];
        const toCreate: CatalogHoliday[] = [];
        for (const holiday of holidays) {
          const eventId = existing.get(holiday.key);
          if (eventId) skipped.push({ key: holiday.key, reason: 'ALREADY_ADDED', eventId });
          else toCreate.push(holiday);
        }
        const [onlySkipped] = skipped;
        if ('keys' in input && input.keys.length === 1 && onlySkipped && toCreate.length === 0) {
          throw conflict(
            API_ERROR_CODES.HOLIDAY_ALREADY_ADDED,
            'This holiday is already in your calendar.',
            {
              holidayKey: onlySkipped.key,
              eventId: onlySkipped.eventId,
            },
          );
        }
        if (toCreate.length === 0) return { createdIds: [], skipped };

        const rows = toCreate.map((holiday) => ({
          id: randomUUID(),
          userId,
          title: holiday.name,
          description: holiday.description,
          category: 'HOLIDAY' as const,
          ...allDayBounds(holiday.startDate, holiday.endDate, timezone),
          allDay: true,
          status: 'PLANNED' as const,
          reminderMinutesBefore,
          notes: null,
          holidayKey: holiday.key,
        }));
        await tx.event.createMany({ data: rows });
        await this.activity.log(tx, {
          userId,
          action: 'calendar.holidays_imported',
          entityType: 'event',
          entityId: rows.length === 1 ? (rows[0]?.id ?? null) : null,
          summary: `Imported ${rows.length} holiday${rows.length === 1 ? '' : 's'} into the calendar`,
          metadata: {
            keys: rows.map((row) => row.holidayKey),
            eventIds: rows.map((row) => row.id),
            skippedKeys: skipped.map((entry) => entry.key),
          },
        });
        return { createdIds: rows.map((row) => row.id), skipped };
      });
    // A concurrent import that won the partial unique index (P2002): re-run once so its events are skipped.
    const { createdIds, skipped } = await run().catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        return run();
      throw error;
    });

    return {
      created: await this.events.summariesByIds(userId, createdIds),
      skipped,
      reminderMinutesBefore,
    };
  }
}

/** Every key must be a catalog key for a supported year; nothing is imported otherwise. */
function resolveImportRequest(input: HolidayImportInput): CatalogHoliday[] {
  if (!('keys' in input)) {
    const catalog = holidayCatalogForYear(input.year);
    if (!catalog) throw invalidYear(input.year);
    return catalog;
  }
  const holidays: CatalogHoliday[] = [];
  const invalidKeys: string[] = [];
  for (const key of input.keys) {
    const holiday = findCatalogHoliday(key);
    if (holiday) holidays.push(holiday);
    else invalidKeys.push(key);
  }
  if (invalidKeys.length > 0) {
    throw unprocessable(API_ERROR_CODES.HOLIDAY_KEY_INVALID, 'Unknown holiday key.', {
      invalidKeys,
    });
  }
  return holidays;
}

/**
 * The caller's active event for each holiday, by key: one carrying its `holidayKey`, or —
 * for events added without a key (the planner's quick add, manual entry) — an equivalent
 * title covering its first day, the rule `/events/upcoming-holidays` uses, so neither
 * surface (nor the calendar auto-sync) adds the same holiday twice.
 */
export async function addedHolidayEvents(
  client: EventReader,
  userId: string,
  holidays: ReadonlyArray<Pick<CatalogHoliday, 'key' | 'name' | 'startDate'>>,
  timezone: string,
): Promise<Map<string, string>> {
  const added = new Map<string, string>();
  if (holidays.length === 0) return added;
  const dates = holidays.map((holiday) => holiday.startDate).sort();
  const rows = await client.event.findMany({
    where: {
      userId,
      deletedAt: null,
      OR: [
        { holidayKey: { in: holidays.map((holiday) => holiday.key) } },
        {
          holidayKey: null,
          startAt: { lt: dateOnlyToUtc(addDaysToDateOnly(dates[dates.length - 1] ?? '', 2)) },
          endAt: { gt: dateOnlyToUtc(addDaysToDateOnly(dates[0] ?? '', -1)) },
        },
      ],
    },
    select: { id: true, holidayKey: true, title: true, startAt: true, endAt: true },
  });
  for (const row of rows) if (row.holidayKey) added.set(row.holidayKey, row.id);
  for (const holiday of holidays) {
    if (added.has(holiday.key)) continue;
    const legacy = rows.find(
      (row) =>
        !row.holidayKey &&
        localDateOf(row.startAt, timezone) <= holiday.startDate &&
        // endAt may be exclusive (next local midnight): its last day is the instant before it.
        holiday.startDate <= localDateOf(new Date(row.endAt.getTime() - 1), timezone) &&
        isEquivalentHolidayTitle(row.title, holiday.name),
    );
    if (legacy) added.set(holiday.key, legacy.id);
  }
  return added;
}

function invalidYear(year: number): ApiError {
  return unprocessable(
    API_ERROR_CODES.HOLIDAY_KEY_INVALID,
    `The holiday catalog covers ${HOLIDAY_CATALOG_MIN_YEAR}–${HOLIDAY_CATALOG_MAX_YEAR}.`,
    { year, minYear: HOLIDAY_CATALOG_MIN_YEAR, maxYear: HOLIDAY_CATALOG_MAX_YEAR },
  );
}

function toHolidayDto(holiday: CatalogHoliday, eventId: string | null): HolidayDto {
  return {
    key: holiday.key,
    year: holiday.year,
    name: holiday.name,
    description: holiday.description,
    kind: holiday.kind,
    calendarBasis: holiday.calendarBasis,
    lunarDate: holiday.lunarDate,
    startDate: holiday.startDate,
    endDate: holiday.endDate,
    allDay: true,
    isOfficialDayOff: holiday.isOfficialDayOff,
    alreadyAdded: eventId !== null,
    eventId,
    catalogVersion: HOLIDAY_CATALOG_VERSION,
  };
}
