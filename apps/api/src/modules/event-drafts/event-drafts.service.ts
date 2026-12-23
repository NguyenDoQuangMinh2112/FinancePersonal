import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type AgentEventDraft } from '@prisma/client';
import {
  API_ERROR_CODES,
  createEventSchema,
  type AgentEventDraftDto,
  type AgentEventDraftListResponse,
  type AgentEventDraftStatus,
  type AgentEventDraftWarning,
  type ConfirmEventDraftResponse,
  type CreateEventDraftInput,
  type EventDraftListQuery,
  type UpdateEventDraftInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable, validationError } from '../../common/api-error';
import { todayInTimeZone } from '../../common/date';
import type { AppEnv } from '../../config/env';
import {
  draftInstants,
  draftNeedsReview,
  parseEventDraftText,
  recomputeDraftWarnings,
} from '../../domain/events/event-draft-parser';
import { findCatalogHoliday } from '../../domain/events/holiday-catalog';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EventsService } from '../events/events.service';
import { TransactionsService } from '../transactions/transactions.service';

const HOUR_MS = 3_600_000;

/**
 * D20 assistant event drafts (API §15.13): free text → one PENDING draft the
 * user reviews, edits and confirms into exactly one new PLANNED event. Drafts
 * never touch existing events.
 */
// shortcut: no 20/min+200/day (create) or 30/min (confirm) rate limits yet — RateLimitService only exposes auth buckets; add them when it grows a generic consume().
// shortcut: terminal drafts are not purged after 30 days yet; add the purge to the daily retention job when one exists.
@Injectable()
export class EventDraftsService {
  private readonly ttlHours: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly transactions: TransactionsService,
    private readonly events: EventsService,
    config: ConfigService<AppEnv, true>,
  ) {
    this.ttlHours = config.get('AGENT_DRAFT_TTL_HOURS', { infer: true });
  }

  async create(userId: string, input: CreateEventDraftInput): Promise<AgentEventDraftDto> {
    const timezone = await this.transactions.requireUserTimezone(userId);
    const now = new Date();
    // shortcut: deterministic rules parser only (provider "rules", so 503 AGENT_UNAVAILABLE never fires); route through LlmGatewayService for free-form recall when needed.
    const parsed = parseEventDraftText(input.text, todayInTimeZone(timezone, now));
    const { startAt, endAt } = draftInstants(parsed, timezone);
    const row = await this.prisma.agentEventDraft.create({
      data: {
        id: randomUUID(),
        userId,
        text: input.text,
        provider: 'rules',
        fallbackUsed: false,
        model: null,
        title: parsed.title,
        description: parsed.description,
        category: parsed.category,
        startAt,
        endAt,
        allDay: parsed.allDay,
        reminderMinutesBefore: parsed.reminderMinutesBefore,
        holidayKey: parsed.holiday?.key ?? null,
        warnings: parsed.warnings,
        needsReview: draftNeedsReview({
          title: parsed.title,
          startAt,
          endAt,
          warnings: parsed.warnings,
        }),
        expiresAt: new Date(now.getTime() + this.ttlHours * HOUR_MS),
      },
    });
    return toDraftDto(row, now);
  }

  async list(userId: string, query: EventDraftListQuery): Promise<AgentEventDraftListResponse> {
    const now = new Date();
    const where: Prisma.AgentEventDraftWhereInput = { userId, ...statusWhere(query.status, now) };
    const [total, rows] = await Promise.all([
      this.prisma.agentEventDraft.count({ where }),
      this.prisma.agentEventDraft.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => toDraftDto(row, now)),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  }

  async get(userId: string, id: string): Promise<AgentEventDraftDto> {
    return toDraftDto(await this.requireDraft(userId, id));
  }

  async update(
    userId: string,
    id: string,
    input: UpdateEventDraftInput,
  ): Promise<AgentEventDraftDto> {
    const now = new Date();
    const draft = await this.requireDraft(userId, id);
    await this.requirePending(draft, now);

    const startAt = editedInstant(input.startAt, draft.startAt);
    const endAt = editedInstant(input.endAt, draft.endAt);
    if (startAt && endAt && endAt.getTime() <= startAt.getTime()) {
      throw validationError('endAt', 'endAt must be after startAt');
    }
    const title = input.title ?? draft.title;
    const warnings = recomputeDraftWarnings(draft.warnings, input, startAt, endAt);
    // Guarded write: a concurrent confirm/discard/expiry makes this match nothing.
    const updated = await this.prisma.agentEventDraft.updateMany({
      where: { id, userId, status: 'PENDING', expiresAt: { gt: now } },
      data: {
        title,
        description: input.description,
        location: input.location,
        category: input.category,
        startAt,
        endAt,
        allDay: input.allDay,
        reminderMinutesBefore: input.reminderMinutesBefore,
        notes: input.notes,
        warnings,
        needsReview: draftNeedsReview({ title, startAt, endAt, warnings }),
      },
    });
    if (updated.count !== 1) throw notPending();
    return this.get(userId, id);
  }

  async confirm(userId: string, id: string): Promise<ConfirmEventDraftResponse> {
    const now = new Date();
    const pending = await this.requireDraft(userId, id);
    await this.requirePending(pending, now);

    const eventId = randomUUID();
    try {
      await this.prisma.$transaction(async (tx) => {
        // Atomic claim: the row lock of this UPDATE serialises concurrent confirms; losers match 0 rows.
        const claimed = await tx.agentEventDraft.updateMany({
          where: { id, userId, status: 'PENDING', expiresAt: { gt: now } },
          data: { status: 'CONFIRMED', confirmedAt: now },
        });
        if (claimed.count !== 1) throw notPending();
        const draft = await tx.agentEventDraft.findFirstOrThrow({ where: { id, userId } });
        const event = validateForConfirm(draft);
        if (draft.holidayKey) {
          const active = await tx.event.findFirst({
            where: { userId, holidayKey: draft.holidayKey, deletedAt: null },
            select: { id: true },
          });
          if (active) throw holidayAlreadyAdded(draft.holidayKey, active.id);
        }
        await tx.event.create({
          data: { id: eventId, userId, ...event, status: 'PLANNED', holidayKey: draft.holidayKey },
        });
        await tx.agentEventDraft.update({ where: { id }, data: { createdEventId: eventId } });
        await this.activity.log(tx, {
          userId,
          action: 'assistant.event_draft.confirmed',
          entityType: 'assistant_event_draft',
          entityId: id,
          summary: `Confirmed event draft ${event.title}`,
          metadata: { draftId: id, eventId },
        });
      });
    } catch (error) {
      // The partial unique index is the final guard against a concurrent add of the same holiday.
      // holidayKey is never editable, so the pre-read value is the one that collided.
      if (isUniqueViolation(error) && pending.holidayKey) {
        const active = await this.prisma.event.findFirst({
          where: { userId, holidayKey: pending.holidayKey, deletedAt: null },
          select: { id: true },
        });
        throw holidayAlreadyAdded(pending.holidayKey, active?.id ?? null);
      }
      throw error;
    }

    const [draft, event] = await Promise.all([
      this.get(userId, id),
      this.events.get(userId, eventId),
    ]);
    return { draft, event };
  }

  async discard(userId: string, id: string): Promise<void> {
    const draft = await this.requireDraft(userId, id);
    if (draft.status === 'DISCARDED') return;
    if (draft.status === 'CONFIRMED') throw notPending();

    const discarded = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.agentEventDraft.updateMany({
        where: { id, userId, status: { in: ['PENDING', 'EXPIRED'] } },
        data: { status: 'DISCARDED', discardedAt: new Date() },
      });
      if (count === 1) {
        await this.activity.log(tx, {
          userId,
          action: 'assistant.event_draft.discarded',
          entityType: 'assistant_event_draft',
          entityId: id,
          summary: `Discarded event draft ${draft.title}`.trim(),
        });
      }
      return count === 1;
    });
    // Lost a race: a concurrent discard is still idempotent, a concurrent confirm is a conflict.
    if (!discarded && (await this.requireDraft(userId, id)).status !== 'DISCARDED')
      throw notPending();
  }

  private async requireDraft(userId: string, id: string): Promise<AgentEventDraft> {
    const draft = await this.prisma.agentEventDraft.findFirst({ where: { id, userId } });
    if (!draft) throw notFound();
    return draft;
  }

  /** Only unexpired PENDING drafts are editable/confirmable; an overdue one is persisted as EXPIRED first. */
  private async requirePending(draft: AgentEventDraft, now: Date): Promise<void> {
    if (draft.status === 'PENDING' && draft.expiresAt.getTime() <= now.getTime()) {
      await this.prisma.agentEventDraft.updateMany({
        where: { id: draft.id, userId: draft.userId, status: 'PENDING' },
        data: { status: 'EXPIRED' },
      });
      throw notPending();
    }
    if (draft.status !== 'PENDING') throw notPending();
  }
}

function notPending() {
  return conflict(
    API_ERROR_CODES.EVENT_DRAFT_NOT_PENDING,
    'This event draft is no longer pending.',
  );
}

function holidayAlreadyAdded(holidayKey: string, eventId: string | null) {
  return conflict(
    API_ERROR_CODES.HOLIDAY_ALREADY_ADDED,
    'This holiday is already in your calendar.',
    {
      holidayKey,
      eventId,
    },
  );
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** PATCH semantics: `undefined` keeps the stored instant, `null` clears it. */
function editedInstant(value: string | null | undefined, current: Date | null): Date | null {
  if (value === undefined) return current;
  return value === null ? null : new Date(value);
}

/** PENDING past `expiresAt` reads as EXPIRED even before it is persisted. */
function statusWhere(
  status: AgentEventDraftStatus | undefined,
  now: Date,
): Prisma.AgentEventDraftWhereInput {
  if (status === 'PENDING') return { status: 'PENDING', expiresAt: { gt: now } };
  if (status === 'EXPIRED') {
    return { OR: [{ status: 'EXPIRED' }, { status: 'PENDING', expiresAt: { lte: now } }] };
  }
  return status ? { status } : {};
}

/** Same field rules as `POST /events`; any issue is `422 EVENT_DRAFT_INVALID`, nothing written. */
function validateForConfirm(draft: AgentEventDraft) {
  const result = createEventSchema.safeParse({
    title: draft.title,
    description: draft.description,
    location: draft.location,
    category: draft.category,
    startAt: draft.startAt?.toISOString() ?? null,
    endAt: draft.endAt?.toISOString() ?? null,
    allDay: draft.allDay,
    reminderMinutesBefore: draft.reminderMinutesBefore,
    notes: draft.notes,
  });
  const issues: Array<{ path: string; message: string; code: string }> = result.success
    ? []
    : result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
        code: issue.code,
      }));
  if (result.success && Date.parse(result.data.endAt) <= Date.parse(result.data.startAt)) {
    issues.push({ path: 'endAt', message: 'endAt must be after startAt', code: 'custom' });
  }
  if (!result.success || issues.length > 0) {
    throw unprocessable(
      API_ERROR_CODES.EVENT_DRAFT_INVALID,
      'The event draft is incomplete or invalid.',
      {
        issues,
      },
    );
  }
  const data = result.data;
  return {
    title: data.title,
    description: data.description ?? null,
    location: data.location ?? null,
    category: data.category,
    startAt: new Date(data.startAt),
    endAt: new Date(data.endAt),
    allDay: data.allDay,
    reminderMinutesBefore: data.reminderMinutesBefore ?? null,
    notes: data.notes ?? null,
  };
}

function toDraftDto(row: AgentEventDraft, now = new Date()): AgentEventDraftDto {
  const holiday = row.holidayKey ? findCatalogHoliday(row.holidayKey) : null;
  return {
    id: row.id,
    status:
      row.status === 'PENDING' && row.expiresAt.getTime() <= now.getTime() ? 'EXPIRED' : row.status,
    text: row.text,
    provider: row.provider,
    fallbackUsed: row.fallbackUsed,
    model: row.model,
    title: row.title,
    description: row.description,
    location: row.location,
    category: row.category,
    startAt: row.startAt?.toISOString() ?? null,
    endAt: row.endAt?.toISOString() ?? null,
    allDay: row.allDay,
    reminderMinutesBefore: row.reminderMinutesBefore,
    notes: row.notes,
    holidayKey: row.holidayKey,
    holiday: holiday && {
      key: holiday.key,
      name: holiday.name,
      year: holiday.year,
      startDate: holiday.startDate,
      endDate: holiday.endDate,
    },
    warnings: row.warnings as AgentEventDraftWarning[],
    needsReview: row.needsReview,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    discardedAt: row.discardedAt?.toISOString() ?? null,
    createdEventId: row.createdEventId,
  };
}
