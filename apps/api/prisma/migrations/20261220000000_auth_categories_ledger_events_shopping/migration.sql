-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "category_kind" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "account_type" AS ENUM ('CASH', 'BANK', 'E_WALLET', 'SAVINGS');

-- CreateEnum
CREATE TYPE "transaction_type" AS ENUM ('INCOME', 'EXPENSE', 'REFUND');

-- CreateEnum
CREATE TYPE "event_category" AS ENUM ('HOLIDAY', 'BIRTHDAY', 'ANNIVERSARY', 'TRAVEL', 'APPOINTMENT', 'DEADLINE', 'PERSONAL', 'OTHER');

-- CreateEnum
CREATE TYPE "event_status" AS ENUM ('PLANNED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'POSTPONED');

-- CreateEnum
CREATE TYPE "shopping_priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "shopping_status" AS ENUM ('PLANNED', 'PURCHASED', 'CANCELLED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "locale" VARCHAR(10) NOT NULL DEFAULT 'vi',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "family_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by_token_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "category_kind" NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "icon" VARCHAR(40),
    "color" VARCHAR(7),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "archived_at" TIMESTAMPTZ(6),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "type" "account_type" NOT NULL,
    "opening_balance" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "color" VARCHAR(7),
    "icon" VARCHAR(40),
    "notes" TEXT,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "type" "transaction_type" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "transaction_date" DATE NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "notes" TEXT,
    "original_transaction_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "description" TEXT,
    "location" VARCHAR(200),
    "category" "event_category" NOT NULL,
    "start_at" TIMESTAMPTZ(6) NOT NULL,
    "end_at" TIMESTAMPTZ(6) NOT NULL,
    "all_day" BOOLEAN NOT NULL DEFAULT false,
    "status" "event_status" NOT NULL DEFAULT 'PLANNED',
    "reminder_minutes_before" INTEGER,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_expenses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "category_id" UUID,
    "planned_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "transaction_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "notes" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "event_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_schedule_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "start_at" TIMESTAMPTZ(6) NOT NULL,
    "end_at" TIMESTAMPTZ(6),
    "location" VARCHAR(200),
    "notes" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "event_schedule_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_checklists" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "is_done" BOOLEAN NOT NULL DEFAULT false,
    "due_date" DATE,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "event_checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopping_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "event_id" UUID,
    "savings_goal_id" UUID,
    "name" VARCHAR(140) NOT NULL,
    "url" TEXT,
    "estimated_price" DECIMAL(18,2),
    "actual_price" DECIMAL(18,2),
    "planned_purchase_date" DATE,
    "priority" "shopping_priority" NOT NULL DEFAULT 'MEDIUM',
    "status" "shopping_status" NOT NULL DEFAULT 'PLANNED',
    "transaction_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "purchased_at" TIMESTAMPTZ(6),
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "shopping_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_logs" (
    "id" BIGSERIAL NOT NULL,
    "user_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(40) NOT NULL,
    "entity_id" UUID,
    "summary" VARCHAR(300) NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_family_id_idx" ON "refresh_tokens"("user_id", "family_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE INDEX "categories_user_id_kind_is_archived_idx" ON "categories"("user_id", "kind", "is_archived");

-- CreateIndex
CREATE UNIQUE INDEX "categories_id_user_id_key" ON "categories"("id", "user_id");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_id_user_id_key" ON "accounts"("id", "user_id");

-- CreateIndex
CREATE INDEX "transactions_user_id_transaction_date_idx" ON "transactions"("user_id", "transaction_date");

-- CreateIndex
CREATE INDEX "transactions_user_id_category_id_transaction_date_idx" ON "transactions"("user_id", "category_id", "transaction_date");

-- CreateIndex
CREATE INDEX "transactions_user_id_account_id_transaction_date_idx" ON "transactions"("user_id", "account_id", "transaction_date");

-- CreateIndex
CREATE INDEX "transactions_user_id_type_transaction_date_idx" ON "transactions"("user_id", "type", "transaction_date");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_id_user_id_key" ON "transactions"("id", "user_id");

-- CreateIndex
CREATE INDEX "events_user_id_start_at_idx" ON "events"("user_id", "start_at");

-- CreateIndex
CREATE INDEX "events_user_id_status_idx" ON "events"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "events_id_user_id_key" ON "events"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "event_expenses_transaction_id_key" ON "event_expenses"("transaction_id");

-- CreateIndex
CREATE INDEX "event_expenses_event_id_sort_order_idx" ON "event_expenses"("event_id", "sort_order");

-- CreateIndex
CREATE INDEX "event_schedule_items_event_id_start_at_idx" ON "event_schedule_items"("event_id", "start_at");

-- CreateIndex
CREATE INDEX "event_checklists_event_id_sort_order_idx" ON "event_checklists"("event_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "shopping_items_transaction_id_key" ON "shopping_items"("transaction_id");

-- CreateIndex
CREATE INDEX "shopping_items_user_id_status_planned_purchase_date_idx" ON "shopping_items"("user_id", "status", "planned_purchase_date");

-- CreateIndex
CREATE INDEX "shopping_items_event_id_idx" ON "shopping_items"("event_id");

-- CreateIndex
CREATE INDEX "shopping_items_savings_goal_id_idx" ON "shopping_items"("savings_goal_id");

-- CreateIndex
CREATE INDEX "activity_logs_user_id_created_at_id_idx" ON "activity_logs"("user_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "activity_logs_user_id_entity_type_entity_id_idx" ON "activity_logs"("user_id", "entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_original_transaction_id_fkey" FOREIGN KEY ("original_transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_expenses" ADD CONSTRAINT "event_expenses_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_expenses" ADD CONSTRAINT "event_expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_expenses" ADD CONSTRAINT "event_expenses_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_schedule_items" ADD CONSTRAINT "event_schedule_items_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_checklists" ADD CONSTRAINT "event_checklists_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Case-insensitive category name uniqueness per user and kind
CREATE UNIQUE INDEX "categories_user_kind_lower_name_uq" ON "categories" ("user_id", "kind", lower("name"));

-- Partial indexes that Prisma schema cannot express
CREATE INDEX "transactions_user_date_active_idx" ON "transactions" ("user_id", "transaction_date" DESC, "created_at" DESC) WHERE "deleted_at" IS NULL;
CREATE INDEX "transactions_user_category_date_active_idx" ON "transactions" ("user_id", "category_id", "transaction_date") WHERE "deleted_at" IS NULL;
CREATE INDEX "transactions_user_account_date_active_idx" ON "transactions" ("user_id", "account_id", "transaction_date") WHERE "deleted_at" IS NULL;
CREATE INDEX "transactions_user_type_date_active_idx" ON "transactions" ("user_id", "type", "transaction_date") WHERE "deleted_at" IS NULL;
CREATE INDEX "transactions_original_active_idx" ON "transactions" ("original_transaction_id") WHERE "original_transaction_id" IS NOT NULL AND "deleted_at" IS NULL;
CREATE INDEX "events_user_start_active_idx" ON "events" ("user_id", "start_at") WHERE "deleted_at" IS NULL;
CREATE INDEX "shopping_items_user_status_planned_active_idx" ON "shopping_items" ("user_id", "status", "planned_purchase_date") WHERE "deleted_at" IS NULL;
CREATE INDEX "accounts_user_active_idx" ON "accounts" ("user_id") WHERE "is_archived" = false;

-- Database invariants
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_amount_positive_chk" CHECK ("amount" > 0);
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_refund_original_chk" CHECK (("type" = 'REFUND' AND "original_transaction_id" IS NOT NULL) OR ("type" IN ('INCOME', 'EXPENSE') AND "original_transaction_id" IS NULL));
ALTER TABLE "events" ADD CONSTRAINT "events_time_order_chk" CHECK ("end_at" > "start_at");
ALTER TABLE "event_expenses" ADD CONSTRAINT "event_expenses_planned_non_negative_chk" CHECK ("planned_amount" >= 0);
ALTER TABLE "event_schedule_items" ADD CONSTRAINT "event_schedule_end_after_start_chk" CHECK ("end_at" IS NULL OR "end_at" >= "start_at");
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_estimated_non_negative_chk" CHECK ("estimated_price" IS NULL OR "estimated_price" >= 0);
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_actual_positive_chk" CHECK ("actual_price" IS NULL OR "actual_price" > 0);
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_purchased_fields_chk" CHECK ("status" <> 'PURCHASED' OR ("actual_price" IS NOT NULL AND "transaction_id" IS NOT NULL AND "purchased_at" IS NOT NULL));

-- Composite ownership foreign keys (MATCH SIMPLE skips nullable ids)
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_user_fk" FOREIGN KEY ("account_id", "user_id") REFERENCES "accounts"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_user_fk" FOREIGN KEY ("category_id", "user_id") REFERENCES "categories"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_original_user_fk" FOREIGN KEY ("original_transaction_id", "user_id") REFERENCES "transactions"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "event_expenses" ADD CONSTRAINT "event_expenses_event_user_fk" FOREIGN KEY ("event_id", "user_id") REFERENCES "events"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "event_expenses" ADD CONSTRAINT "event_expenses_category_user_fk" FOREIGN KEY ("category_id", "user_id") REFERENCES "categories"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "event_expenses" ADD CONSTRAINT "event_expenses_transaction_user_fk" FOREIGN KEY ("transaction_id", "user_id") REFERENCES "transactions"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "event_schedule_items" ADD CONSTRAINT "event_schedule_event_user_fk" FOREIGN KEY ("event_id", "user_id") REFERENCES "events"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "event_checklists" ADD CONSTRAINT "event_checklists_event_user_fk" FOREIGN KEY ("event_id", "user_id") REFERENCES "events"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_event_user_fk" FOREIGN KEY ("event_id", "user_id") REFERENCES "events"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_transaction_user_fk" FOREIGN KEY ("transaction_id", "user_id") REFERENCES "transactions"("id", "user_id") ON DELETE RESTRICT;
