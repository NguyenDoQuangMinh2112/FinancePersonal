-- CreateEnum
CREATE TYPE "agent_event_draft_status" AS ENUM ('PENDING', 'CONFIRMED', 'DISCARDED', 'EXPIRED');

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "holiday_key" VARCHAR(80);

-- CreateTable
CREATE TABLE "agent_event_drafts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "status" "agent_event_draft_status" NOT NULL DEFAULT 'PENDING',
    "provider_used" VARCHAR(20) NOT NULL,
    "fallback_used" BOOLEAN NOT NULL DEFAULT false,
    "model" VARCHAR(100),
    "title" VARCHAR(140) NOT NULL,
    "description" TEXT,
    "location" VARCHAR(200),
    "category" "event_category" NOT NULL,
    "start_at" TIMESTAMPTZ(6),
    "end_at" TIMESTAMPTZ(6),
    "all_day" BOOLEAN NOT NULL DEFAULT false,
    "reminder_minutes_before" INTEGER,
    "notes" TEXT,
    "holiday_key" VARCHAR(80),
    "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "needs_review" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(6),
    "discarded_at" TIMESTAMPTZ(6),
    "created_event_id" UUID,

    CONSTRAINT "agent_event_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_event_drafts_user_id_created_at_id_idx" ON "agent_event_drafts"("user_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "agent_event_drafts_user_id_status_idx" ON "agent_event_drafts"("user_id", "status");

-- AddForeignKey
ALTER TABLE "agent_event_drafts" ADD CONSTRAINT "agent_event_drafts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_event_drafts" ADD CONSTRAINT "agent_event_drafts_created_event_id_fkey" FOREIGN KEY ("created_event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One active event per D20 holiday key per user; deleted events do not block re-import.
CREATE UNIQUE INDEX "events_user_holiday_key_active_uq" ON "events" ("user_id", "holiday_key") WHERE "deleted_at" IS NULL AND "holiday_key" IS NOT NULL;
