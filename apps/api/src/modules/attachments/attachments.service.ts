import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Attachment } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import {
  API_ERROR_CODES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_OWNER,
  type AttachmentDto,
  type AttachmentMimeType,
  type AttachmentOwnerInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { ApiError, notFound, unprocessable, validationError } from '../../common/api-error';
import type { AppEnv } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import {
  extensionMatches,
  isAllowedMimeType,
  sanitizeFileName,
  sniffMimeType,
} from './attachment-files';

/** The multer (memory storage) fields this module reads. */
export interface UploadedAttachmentFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface AttachmentDownload {
  fileName: string;
  mimeType: AttachmentMimeType;
  data: Buffer;
}

const HOUR_MS = 60 * 60 * 1000;
const ORPHAN_FILE_AGE_MS = 24 * HOUR_MS;

/** Upload limit: MAX_UPLOAD_BYTES may only lower the D13 cap (the DB CHECK enforces it). */
export function attachmentByteLimit(config: ConfigService<AppEnv, true>): number {
  return Math.min(config.get('MAX_UPLOAD_BYTES', { infer: true }), MAX_ATTACHMENT_BYTES);
}

export function attachmentTooLarge(limitBytes: number): ApiError {
  return new ApiError(
    413,
    API_ERROR_CODES.ATTACHMENT_TOO_LARGE,
    'The file exceeds the upload size limit.',
    { maxBytes: limitBytes },
  );
}

function toDto(row: Attachment): AttachmentDto {
  return {
    id: row.id,
    originalName: row.originalName,
    mimeType: row.mimeType as AttachmentMimeType,
    sizeBytes: row.sizeBytes,
    ownerType: row.transactionId ? 'TRANSACTION' : 'EVENT',
    ownerId: (row.transactionId ?? row.eventId) as string,
    createdAt: row.createdAt.toISOString(),
  };
}

function ownerWhere({ ownerType, ownerId }: AttachmentOwnerInput) {
  return ownerType === 'TRANSACTION' ? { transactionId: ownerId } : { eventId: ownerId };
}

/** Attachments whose owner was soft-deleted are hidden exactly like the owner. */
const LIVE_OWNER = {
  OR: [{ transaction: { deletedAt: null } }, { event: { deletedAt: null } }],
};

/**
 * Private attachments on transactions and events (API §5.6, PRD D13): allow-list
 * verified by magic bytes, random `{userId}/{uuid}` keys, max 5 active per owner,
 * owner-only access (404 otherwise), soft-deleted metadata.
 */
@Injectable()
export class AttachmentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AttachmentsService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly activity: ActivityService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  onModuleInit(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(() => {
      void this.cleanup().catch((error: unknown) => {
        this.logger.error(
          `Attachment cleanup failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      });
    }, 6 * HOUR_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async list(userId: string, owner: AttachmentOwnerInput): Promise<AttachmentDto[]> {
    await this.assertOwner(userId, owner);
    const rows = await this.prisma.attachment.findMany({
      where: { userId, deletedAt: null, ...ownerWhere(owner) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toDto);
  }

  async upload(
    userId: string,
    owner: AttachmentOwnerInput,
    file: UploadedAttachmentFile | undefined,
  ): Promise<AttachmentDto> {
    if (!file || file.size === 0) throw validationError('file', 'A non-empty file is required.');
    // Defense in depth: multer already stops reading past this limit.
    const limitBytes = attachmentByteLimit(this.config);
    if (file.size > limitBytes) throw attachmentTooLarge(limitBytes);
    if (!isAllowedMimeType(file.mimetype) || !extensionMatches(file.originalname, file.mimetype)) {
      throw unprocessable(
        API_ERROR_CODES.ATTACHMENT_TYPE_NOT_ALLOWED,
        'Only JPEG, PNG, WebP and PDF files are allowed.',
      );
    }
    if (sniffMimeType(file.buffer) !== file.mimetype) {
      throw new ApiError(
        415,
        API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
        'The file content does not match its declared type.',
      );
    }

    const mimeType = file.mimetype;
    const storageKey = `${userId}/${randomUUID()}`;
    await this.storage.write(storageKey, file.buffer);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        // Row lock serializes concurrent uploads so the per-owner limit holds.
        const locked =
          owner.ownerType === 'TRANSACTION'
            ? await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM transactions
                WHERE id = ${owner.ownerId}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
                FOR UPDATE`
            : await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM events
                WHERE id = ${owner.ownerId}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
                FOR UPDATE`;
        if (locked.length === 0) throw notFound();

        const active = await tx.attachment.count({
          where: { userId, deletedAt: null, ...ownerWhere(owner) },
        });
        if (active >= MAX_ATTACHMENTS_PER_OWNER) {
          throw unprocessable(
            API_ERROR_CODES.ATTACHMENT_LIMIT_REACHED,
            `An item can have at most ${MAX_ATTACHMENTS_PER_OWNER} attachments.`,
            { max: MAX_ATTACHMENTS_PER_OWNER },
          );
        }

        const created = await tx.attachment.create({
          data: {
            id: randomUUID(),
            userId,
            ...ownerWhere(owner),
            originalName: sanitizeFileName(file.originalname, mimeType),
            storageKey,
            mimeType,
            sizeBytes: file.size,
            checksumSha256: createHash('sha256').update(file.buffer).digest('hex'),
          },
        });
        await this.activity.log(tx, {
          userId,
          action: 'attachment.uploaded',
          entityType: owner.ownerType === 'TRANSACTION' ? 'transaction' : 'event',
          entityId: owner.ownerId,
          summary: 'Uploaded attachment',
          metadata: { attachmentId: created.id },
        });
        return created;
      });
      return toDto(row);
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async download(userId: string, id: string): Promise<AttachmentDownload> {
    const row = await this.prisma.attachment.findFirst({
      where: { id, userId, deletedAt: null, ...LIVE_OWNER },
    });
    if (!row) throw notFound();
    const data = await this.storage.read(row.storageKey).catch((error: unknown) => {
      this.logger.error(`Attachment ${row.id} could not be read from storage.`);
      throw error instanceof Error && 'code' in error && error.code === 'ENOENT'
        ? notFound()
        : error;
    });
    return { fileName: row.originalName, mimeType: row.mimeType as AttachmentMimeType, data };
  }

  async remove(userId: string, id: string): Promise<void> {
    const row = await this.prisma.attachment.findFirst({
      where: { id, userId, deletedAt: null, ...LIVE_OWNER },
    });
    if (!row) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      // Claim atomically so a concurrent delete gets 404 instead of a second log row.
      const claimed = await tx.attachment.updateMany({
        where: { id, userId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      if (claimed.count === 0) throw notFound();
      await this.activity.log(tx, {
        userId,
        action: 'attachment.deleted',
        entityType: row.transactionId ? 'transaction' : 'event',
        entityId: row.transactionId ?? row.eventId,
        summary: 'Deleted attachment',
        metadata: { attachmentId: row.id },
      });
    });
    // Metadata stays soft-deleted (BR-15); the bytes go now, or in the next cleanup.
    await this.storage.remove(row.storageKey).catch(() => undefined);
  }

  /**
   * Soft-deletes attachments of soft-deleted transactions/events and removes
   * files that no active row references once they are older than 24 hours.
   */
  async cleanup(now = new Date()): Promise<{ ownersDeleted: number; filesRemoved: number }> {
    const orphaned = await this.prisma.attachment.findMany({
      where: {
        deletedAt: null,
        OR: [
          { transaction: { deletedAt: { not: null } } },
          { event: { deletedAt: { not: null } } },
        ],
      },
      select: { id: true },
    });
    if (orphaned.length > 0) {
      await this.prisma.attachment.updateMany({
        where: { id: { in: orphaned.map((row) => row.id) }, deletedAt: null },
        data: { deletedAt: now },
      });
    }

    const stale = (await this.storage.listKeys()).filter(
      (file) => now.getTime() - file.modifiedAt.getTime() > ORPHAN_FILE_AGE_MS,
    );
    let filesRemoved = 0;
    for (let start = 0; start < stale.length; start += 500) {
      const batch = stale.slice(start, start + 500).map((file) => file.key);
      const live = await this.prisma.attachment.findMany({
        where: { storageKey: { in: batch }, deletedAt: null },
        select: { storageKey: true },
      });
      const keep = new Set(live.map((row) => row.storageKey));
      for (const key of batch) {
        if (keep.has(key)) continue;
        await this.storage.remove(key);
        filesRemoved += 1;
      }
    }
    return { ownersDeleted: orphaned.length, filesRemoved };
  }

  private async assertOwner(userId: string, owner: AttachmentOwnerInput): Promise<void> {
    const where = { id: owner.ownerId, userId, deletedAt: null };
    const found =
      owner.ownerType === 'TRANSACTION'
        ? await this.prisma.transaction.findFirst({ where, select: { id: true } })
        : await this.prisma.event.findFirst({ where, select: { id: true } });
    if (!found) throw notFound();
  }
}
