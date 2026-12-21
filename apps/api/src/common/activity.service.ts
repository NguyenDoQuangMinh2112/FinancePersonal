import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../infrastructure/prisma/prisma.service';

export interface ActivityLogInput {
  userId: string;
  /** Defaults to `userId`; pass `null` for system-generated entries. */
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Prisma.InputJsonValue;
}

type ActivityClient = Pick<Prisma.TransactionClient, 'activityLog'>;

/** Writes display-safe audit rows inside the caller's database transaction. */
@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  async log(client: ActivityClient | PrismaService, input: ActivityLogInput): Promise<void> {
    const target = client as ActivityClient;
    await target.activityLog.create({
      data: {
        userId: input.userId,
        actorUserId: input.actorUserId === undefined ? input.userId : input.actorUserId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary.slice(0, 300),
        ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
      },
    });
  }

  /** Convenience for writes that are not part of a larger transaction. */
  logDirect(input: ActivityLogInput): Promise<void> {
    return this.log(this.prisma, input);
  }
}
