import { z } from 'zod';

/** Private transaction/event attachments (docs/API_SPECIFICATION.md §5.6, PRD D13). */

export const ATTACHMENT_OWNER_TYPES = ['TRANSACTION', 'EVENT'] as const;
export type AttachmentOwnerType = (typeof ATTACHMENT_OWNER_TYPES)[number];

export const ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;
export type AttachmentMimeType = (typeof ATTACHMENT_MIME_TYPES)[number];

/** D13 caps; the server can only lower the byte limit (MAX_UPLOAD_BYTES). */
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_OWNER = 5;

/** Multipart fields of `POST /attachments` and the query of `GET /attachments`. */
export const attachmentOwnerSchema = z.object({
  ownerType: z.enum(ATTACHMENT_OWNER_TYPES),
  ownerId: z.uuid(),
});
export type AttachmentOwnerInput = z.infer<typeof attachmentOwnerSchema>;

export interface AttachmentDto {
  id: string;
  originalName: string;
  mimeType: AttachmentMimeType;
  sizeBytes: number;
  ownerType: AttachmentOwnerType;
  ownerId: string;
  createdAt: string;
}

export interface AttachmentListResponse {
  data: AttachmentDto[];
}
