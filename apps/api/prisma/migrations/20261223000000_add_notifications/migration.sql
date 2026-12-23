-- D14 in-app notifications and D21 external channel preferences/deliveries.

-- CreateEnum
CREATE TYPE "notification_type" AS ENUM ('BUDGET_NEAR_LIMIT', 'BUDGET_EXCEEDED', 'EVENT_REMINDER', 'SHOPPING_DUE', 'GOAL_DEADLINE', 'SYSTEM');

-- CreateEnum
CREATE TYPE "external_notification_type" AS ENUM ('EVENT_REMINDER', 'BUDGET_THRESHOLD', 'SHOPPING_DUE', 'GOAL_DEADLINE');

-- CreateEnum
CREATE TYPE "notification_channel" AS ENUM ('WEB_PUSH', 'EMAIL', 'ZALO_ZNS');

-- CreateEnum
CREATE TYPE "notification_delivery_status" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED', 'SUPPRESSED_QUIET_HOURS', 'SUPERSEDED');

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "notification_type" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "link_path" VARCHAR(200),
    "dedupe_key" VARCHAR(200),
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "user_id" UUID NOT NULL,
    "web_push_enabled" BOOLEAN NOT NULL DEFAULT false,
    "email_enabled" BOOLEAN NOT NULL DEFAULT false,
    "zalo_enabled" BOOLEAN NOT NULL DEFAULT false,
    "web_push_types" JSONB NOT NULL DEFAULT '[]',
    "email_types" JSONB NOT NULL DEFAULT '[]',
    "zalo_types" JSONB NOT NULL DEFAULT '[]',
    "quiet_hours_enabled" BOOLEAN NOT NULL DEFAULT false,
    "quiet_hours_start" VARCHAR(5) NOT NULL DEFAULT '22:00',
    "quiet_hours_end" VARCHAR(5) NOT NULL DEFAULT '07:00',
    "zalo_user_id" VARCHAR(191),
    "zalo_display_name" VARCHAR(120),
    "zalo_linked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "notification_preferences_quiet_hours_start_check" CHECK ("quiet_hours_start" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    CONSTRAINT "notification_preferences_quiet_hours_end_check" CHECK ("quiet_hours_end" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    CONSTRAINT "notification_preferences_quiet_hours_distinct_check" CHECK ("quiet_hours_start" <> "quiet_hours_end")
);

-- CreateTable
CREATE TABLE "web_push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "endpoint_hash" CHAR(64) NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "user_agent" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "last_used_at" TIMESTAMPTZ(6),
    "last_failure_at" TIMESTAMPTZ(6),

    CONSTRAINT "web_push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zalo_link_states" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "state_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "zalo_link_states_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_deliveries" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel" "notification_channel" NOT NULL,
    "status" "notification_delivery_status" NOT NULL DEFAULT 'PENDING',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "last_error_code" VARCHAR(64),
    "last_attempt_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notification_deliveries_attempt_count_check" CHECK ("attempt_count" >= 0),
    CONSTRAINT "notification_deliveries_max_attempts_check" CHECK ("max_attempts" >= 1),
    CONSTRAINT "notification_deliveries_sent_at_check" CHECK (("status" = 'SENT' AND "sent_at" IS NOT NULL) OR ("status" <> 'SENT' AND "sent_at" IS NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_id_user_id_key" ON "notifications"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_dedupe_key_key" ON "notifications"("user_id", "dedupe_key");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_created_at_idx" ON "notifications"("user_id", "read_at", "created_at" DESC);

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "web_push_subscriptions_user_id_endpoint_hash_key" ON "web_push_subscriptions"("user_id", "endpoint_hash");

-- CreateIndex
CREATE INDEX "web_push_subscriptions_user_id_created_at_idx" ON "web_push_subscriptions"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "zalo_link_states_state_hash_key" ON "zalo_link_states"("state_hash");

-- CreateIndex
CREATE INDEX "zalo_link_states_user_id_expires_at_active_idx" ON "zalo_link_states"("user_id", "expires_at") WHERE "used_at" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "notification_deliveries_notification_id_channel_key" ON "notification_deliveries"("notification_id", "channel");

-- CreateIndex
CREATE INDEX "notification_deliveries_user_id_created_at_idx" ON "notification_deliveries"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "notification_deliveries_user_id_channel_created_at_idx" ON "notification_deliveries"("user_id", "channel", "created_at" DESC);

-- CreateIndex
CREATE INDEX "notification_deliveries_pending_updated_at_idx" ON "notification_deliveries"("updated_at") WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "web_push_subscriptions" ADD CONSTRAINT "web_push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "zalo_link_states" ADD CONSTRAINT "zalo_link_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_user_id_fkey" FOREIGN KEY ("notification_id", "user_id") REFERENCES "notifications"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
