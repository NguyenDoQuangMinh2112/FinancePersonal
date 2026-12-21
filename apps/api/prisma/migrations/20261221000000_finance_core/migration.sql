-- Transfers, budgets, annual/savings goals, contributions and recurring rules.

-- CreateEnum
CREATE TYPE "transfer_purpose" AS ENUM ('GENERAL', 'SAVINGS_CONTRIBUTION', 'SAVINGS_WITHDRAWAL');

-- CreateEnum
CREATE TYPE "annual_goal_category" AS ENUM ('SAVINGS', 'TRAVEL', 'PURCHASE', 'EDUCATION', 'HEALTH', 'OTHER');

-- CreateEnum
CREATE TYPE "annual_goal_metric" AS ENUM ('AMOUNT', 'COUNT');

-- CreateEnum
CREATE TYPE "goal_status" AS ENUM ('ACTIVE', 'ACHIEVED', 'PAUSED', 'MISSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "savings_goal_type" AS ENUM ('EMERGENCY', 'VACATION', 'EDUCATION', 'HOME', 'RETIREMENT', 'GADGET', 'OTHER');

-- CreateEnum
CREATE TYPE "savings_direction" AS ENUM ('CONTRIBUTE', 'WITHDRAW');

-- CreateEnum
CREATE TYPE "recurring_frequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY');

-- CreateTable
CREATE TABLE "transfers" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "from_account_id" UUID NOT NULL,
    "to_account_id" UUID NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "transfer_date" DATE NOT NULL,
    "description" VARCHAR(200),
    "purpose" "transfer_purpose" NOT NULL DEFAULT 'GENERAL',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budgets" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "budget_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "planned_amount" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "budget_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "annual_goals" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "plan_year" SMALLINT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "category" "annual_goal_category" NOT NULL,
    "metric" "annual_goal_metric" NOT NULL DEFAULT 'AMOUNT',
    "target_amount" DECIMAL(18,2),
    "target_count" INTEGER,
    "current_count" INTEGER NOT NULL DEFAULT 0,
    "start_date" DATE NOT NULL,
    "deadline" DATE NOT NULL,
    "monthly_allocation_amount" DECIMAL(18,2),
    "status" "goal_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "annual_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "savings_goals" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "annual_goal_id" UUID,
    "account_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "type" "savings_goal_type" NOT NULL,
    "target_amount" DECIMAL(18,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "start_date" DATE NOT NULL,
    "deadline" DATE,
    "status" "goal_status" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "savings_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "savings_contributions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "goal_id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "direction" "savings_direction" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "from_account_id" UUID NOT NULL,
    "to_account_id" UUID NOT NULL,
    "contribution_date" DATE NOT NULL,
    "note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "savings_contributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_transactions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "type" "transaction_type" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "description" VARCHAR(200) NOT NULL,
    "notes" TEXT,
    "frequency" "recurring_frequency" NOT NULL,
    "interval" INTEGER NOT NULL DEFAULT 1,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "next_occurrence_date" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "recurring_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_occurrences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "recurring_rule_id" UUID NOT NULL,
    "occurrence_date" DATE NOT NULL,
    "transaction_id" UUID NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurring_occurrences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transfers_user_id_transfer_date_idx" ON "transfers"("user_id", "transfer_date");
CREATE INDEX "transfers_user_id_from_account_id_idx" ON "transfers"("user_id", "from_account_id");
CREATE INDEX "transfers_user_id_to_account_id_idx" ON "transfers"("user_id", "to_account_id");
CREATE UNIQUE INDEX "transfers_id_user_id_key" ON "transfers"("id", "user_id");

CREATE INDEX "budgets_user_id_year_month_idx" ON "budgets"("user_id", "year", "month");
CREATE UNIQUE INDEX "budgets_id_user_id_key" ON "budgets"("id", "user_id");

CREATE INDEX "budget_items_user_id_category_id_idx" ON "budget_items"("user_id", "category_id");
CREATE UNIQUE INDEX "budget_items_budget_id_category_id_key" ON "budget_items"("budget_id", "category_id");

CREATE INDEX "annual_goals_user_id_plan_year_status_idx" ON "annual_goals"("user_id", "plan_year", "status");
CREATE UNIQUE INDEX "annual_goals_id_user_id_key" ON "annual_goals"("id", "user_id");

CREATE INDEX "savings_goals_user_id_status_idx" ON "savings_goals"("user_id", "status");
CREATE INDEX "savings_goals_annual_goal_id_idx" ON "savings_goals"("annual_goal_id");
CREATE INDEX "savings_goals_account_id_idx" ON "savings_goals"("account_id");
CREATE UNIQUE INDEX "savings_goals_id_user_id_key" ON "savings_goals"("id", "user_id");

CREATE UNIQUE INDEX "savings_contributions_transfer_id_key" ON "savings_contributions"("transfer_id");
CREATE INDEX "savings_contributions_user_id_goal_id_contribution_date_idx" ON "savings_contributions"("user_id", "goal_id", "contribution_date");
CREATE INDEX "savings_contributions_transfer_id_idx" ON "savings_contributions"("transfer_id");

CREATE INDEX "recurring_transactions_user_id_is_active_next_occurrence_da_idx" ON "recurring_transactions"("user_id", "is_active", "next_occurrence_date");
CREATE UNIQUE INDEX "recurring_transactions_id_user_id_key" ON "recurring_transactions"("id", "user_id");

CREATE UNIQUE INDEX "recurring_occurrences_transaction_id_key" ON "recurring_occurrences"("transaction_id");
CREATE INDEX "recurring_occurrences_user_id_occurrence_date_idx" ON "recurring_occurrences"("user_id", "occurrence_date");
CREATE UNIQUE INDEX "recurring_occurrences_recurring_rule_id_occurrence_date_key" ON "recurring_occurrences"("recurring_rule_id", "occurrence_date");

-- Foreign keys
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_savings_goal_id_fkey" FOREIGN KEY ("savings_goal_id") REFERENCES "savings_goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "transfers" ADD CONSTRAINT "transfers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_account_id_fkey" FOREIGN KEY ("from_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_account_id_fkey" FOREIGN KEY ("to_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "budgets" ADD CONSTRAINT "budgets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_budget_id_fkey" FOREIGN KEY ("budget_id") REFERENCES "budgets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "annual_goals" ADD CONSTRAINT "annual_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_annual_goal_id_fkey" FOREIGN KEY ("annual_goal_id") REFERENCES "annual_goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "savings_goals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_from_account_id_fkey" FOREIGN KEY ("from_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_to_account_id_fkey" FOREIGN KEY ("to_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_recurring_rule_id_fkey" FOREIGN KEY ("recurring_rule_id") REFERENCES "recurring_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Composite ownership foreign keys
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_user_fk" FOREIGN KEY ("from_account_id", "user_id") REFERENCES "accounts"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_user_fk" FOREIGN KEY ("to_account_id", "user_id") REFERENCES "accounts"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_budget_user_fk" FOREIGN KEY ("budget_id", "user_id") REFERENCES "budgets"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_category_user_fk" FOREIGN KEY ("category_id", "user_id") REFERENCES "categories"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_account_user_fk" FOREIGN KEY ("account_id", "user_id") REFERENCES "accounts"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_goal_user_fk" FOREIGN KEY ("goal_id", "user_id") REFERENCES "savings_goals"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_from_user_fk" FOREIGN KEY ("from_account_id", "user_id") REFERENCES "accounts"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_to_user_fk" FOREIGN KEY ("to_account_id", "user_id") REFERENCES "accounts"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_account_user_fk" FOREIGN KEY ("account_id", "user_id") REFERENCES "accounts"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_category_user_fk" FOREIGN KEY ("category_id", "user_id") REFERENCES "categories"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_rule_user_fk" FOREIGN KEY ("recurring_rule_id", "user_id") REFERENCES "recurring_transactions"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_transaction_user_fk" FOREIGN KEY ("transaction_id", "user_id") REFERENCES "transactions"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_savings_goal_user_fk" FOREIGN KEY ("savings_goal_id", "user_id") REFERENCES "savings_goals"("id", "user_id") ON DELETE RESTRICT;

-- Partial indexes that Prisma schema cannot express
CREATE UNIQUE INDEX "budgets_user_period_uq" ON "budgets" ("user_id", "year", "month") WHERE "deleted_at" IS NULL;
CREATE INDEX "transfers_user_date_active_idx" ON "transfers" ("user_id", "transfer_date" DESC) WHERE "deleted_at" IS NULL;
CREATE INDEX "recurring_transactions_due_idx" ON "recurring_transactions" ("is_active", "next_occurrence_date") WHERE "deleted_at" IS NULL AND "is_active" = true;
CREATE INDEX "recurring_transactions_user_active_idx" ON "recurring_transactions" ("user_id", "is_active", "next_occurrence_date") WHERE "deleted_at" IS NULL;
CREATE INDEX "savings_goals_user_active_idx" ON "savings_goals" ("user_id", "status") WHERE "deleted_at" IS NULL;
CREATE INDEX "annual_goals_user_year_active_idx" ON "annual_goals" ("user_id", "plan_year", "status") WHERE "deleted_at" IS NULL;
CREATE INDEX "savings_contributions_goal_date_active_idx" ON "savings_contributions" ("user_id", "goal_id", "contribution_date", "created_at") WHERE "deleted_at" IS NULL;
CREATE INDEX "budget_items_user_idx" ON "budget_items" ("user_id", "budget_id");

-- Database invariants
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_amount_positive_chk" CHECK ("amount" > 0);
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_distinct_accounts_chk" CHECK ("from_account_id" <> "to_account_id");
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_period_chk" CHECK ("year" BETWEEN 2000 AND 2100 AND "month" BETWEEN 1 AND 12);
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_planned_positive_chk" CHECK ("planned_amount" > 0);
ALTER TABLE "annual_goals" ADD CONSTRAINT "annual_goals_year_chk" CHECK ("plan_year" BETWEEN 2000 AND 2100);
ALTER TABLE "annual_goals" ADD CONSTRAINT "annual_goals_dates_chk" CHECK ("deadline" >= "start_date");
ALTER TABLE "annual_goals" ADD CONSTRAINT "annual_goals_metric_chk" CHECK (
  ("metric" = 'AMOUNT' AND "target_amount" > 0 AND "target_count" IS NULL AND "current_count" = 0)
  OR ("metric" = 'COUNT' AND "target_count" > 0 AND "current_count" BETWEEN 0 AND "target_count" AND "target_amount" IS NULL AND "monthly_allocation_amount" IS NULL)
);
ALTER TABLE "annual_goals" ADD CONSTRAINT "annual_goals_allocation_chk" CHECK ("monthly_allocation_amount" IS NULL OR "monthly_allocation_amount" > 0);
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_target_positive_chk" CHECK ("target_amount" > 0);
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_dates_chk" CHECK ("deadline" IS NULL OR "deadline" >= "start_date");
ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_amount_positive_chk" CHECK ("amount" > 0);
ALTER TABLE "savings_contributions" ADD CONSTRAINT "savings_contributions_distinct_accounts_chk" CHECK ("from_account_id" <> "to_account_id");
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_type_chk" CHECK ("type" IN ('INCOME', 'EXPENSE'));
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_amount_positive_chk" CHECK ("amount" > 0);
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_interval_chk" CHECK ("interval" BETWEEN 1 AND 12);
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_dates_chk" CHECK ("end_date" IS NULL OR "end_date" >= "start_date");
