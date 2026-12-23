import { z } from 'zod';
import { paginationQueryShape } from './common';
import { quietHourTimeSchema } from './notifications';

/**
 * Milo Email Digest (API §16.5): opt-in periodic "your report is ready" email to the
 * account's own address. Content is generic (D21/BR-39): period + deep link, no figures.
 */

export const EMAIL_DIGEST_FREQUENCIES = ['MONTHLY', 'WEEKLY'] as const;
export type EmailDigestFrequency = (typeof EMAIL_DIGEST_FREQUENCIES)[number];
export const emailDigestFrequencySchema = z.enum(EMAIL_DIGEST_FREQUENCIES);

export interface EmailDigestPreferencesDto {
  enabled: boolean;
  /** Server-derived: the Email channel is configured (NOTIFY_EMAIL_ENABLED + provider + EMAIL_FROM). */
  available: boolean;
  frequency: EmailDigestFrequency;
  /** Local `HH:mm` in `timezone`. */
  sendTime: string;
  timezone: string;
  /** Read-only: always the account email. */
  recipientEmail: string;
  nextSendAt: string | null;
}

export const updateEmailDigestPreferencesSchema = z
  .object({
    enabled: z.boolean().optional(),
    frequency: emailDigestFrequencySchema.optional(),
    sendTime: quietHourTimeSchema.optional(),
  })
  .strict();
export type UpdateEmailDigestPreferencesInput = z.infer<typeof updateEmailDigestPreferencesSchema>;

export const emailDigestPreviewQuerySchema = z.object({
  frequency: z.preprocess(
    (value) => (value === '' ? undefined : value),
    emailDigestFrequencySchema.optional(),
  ),
});
export type EmailDigestPreviewQuery = z.infer<typeof emailDigestPreviewQuerySchema>;

export interface EmailDigestPreviewDto {
  subject: string;
  text: string;
  html: string;
  periodLabel: string;
  linkPath: string;
}

export const emailDigestDeliveryListQuerySchema = z.object({ ...paginationQueryShape });
export type EmailDigestDeliveryListQuery = z.infer<typeof emailDigestDeliveryListQuerySchema>;

export const emailDigestUnsubscribeSchema = z
  .object({ token: z.string().trim().min(1).max(512) })
  .strict();
export type EmailDigestUnsubscribeInput = z.infer<typeof emailDigestUnsubscribeSchema>;

export interface EmailDigestUnsubscribeResponse {
  unsubscribed: true;
}
