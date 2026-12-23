-- Milo Email Digest (report_next_phase.md §4.3.11, Phương án A): REPORT_DIGEST in-app
-- notification type + per-user digest preferences on notification_preferences.

-- AlterEnum
ALTER TYPE "notification_type" ADD VALUE 'REPORT_DIGEST';

-- CreateEnum
CREATE TYPE "email_digest_frequency" AS ENUM ('MONTHLY', 'WEEKLY');

-- AlterTable
ALTER TABLE "notification_preferences" ADD COLUMN     "email_digest_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "email_digest_frequency" "email_digest_frequency" NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "email_digest_send_time" VARCHAR(5) NOT NULL DEFAULT '08:00',
ADD COLUMN     "email_digest_since" TIMESTAMPTZ(6),
ADD CONSTRAINT "notification_preferences_email_digest_send_time_check" CHECK ("email_digest_send_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
