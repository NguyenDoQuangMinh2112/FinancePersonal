import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { ActivityItemDto, ActivityListResponse, ActivityQuery } from '@finmate/contracts';
import { validationError } from '../../common/api-error';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

const MAX_BIGINT = 9223372036854775807n;

function parseCursor(cursor: string | undefined): bigint | undefined {
  if (cursor === undefined) return undefined;
  if (!/^\d+$/.test(cursor)) throw validationError('cursor', 'Expected a numeric cursor.');
  const value = BigInt(cursor);
  if (value > MAX_BIGINT) throw validationError('cursor', 'Expected a valid cursor.');
  return value;
}

function asMetadata(value: Prisma.JsonValue | null): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

@Injectable()
export class ActivityFeedService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, query: ActivityQuery): Promise<ActivityListResponse> {
    const where: Prisma.ActivityLogWhereInput = { userId };
    if (query.entityType) where.entityType = query.entityType;
    if (query.action) where.action = query.action;
    const cursorId = parseCursor(query.cursor);
    if (cursorId !== undefined) where.id = { lt: cursorId };

    const rows = await this.prisma.activityLog.findMany({
      where,
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;

    const actorIds = [
      ...new Set(page.map((row) => row.actorUserId).filter((id): id is string => Boolean(id))),
    ];
    const users = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, displayName: true },
        })
      : [];
    const displayNames = new Map(users.map((user) => [user.id, user.displayName]));

    const data: ActivityItemDto[] = page.map((row) => ({
      id: row.id.toString(),
      actor: row.actorUserId
        ? { userId: row.actorUserId, displayName: displayNames.get(row.actorUserId) ?? '' }
        : null,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      summary: row.summary,
      metadata: asMetadata(row.metadata),
      createdAt: row.createdAt.toISOString(),
    }));

    const last = page.at(-1);
    return {
      data,
      pageInfo: {
        nextCursor: hasMore && last ? last.id.toString() : null,
        hasMore,
      },
    };
  }
}
