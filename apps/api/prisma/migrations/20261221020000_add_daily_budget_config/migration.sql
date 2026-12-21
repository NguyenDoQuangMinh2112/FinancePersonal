-- CreateTable
CREATE TABLE "daily_budget_configs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "total_amount" DECIMAL(18,2) NOT NULL,
    "start_date" DATE NOT NULL,
    "days" INTEGER NOT NULL,
    "included_category_ids" UUID[] NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "daily_budget_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_budget_configs_user_id_key" ON "daily_budget_configs"("user_id");

-- AddForeignKey
ALTER TABLE "daily_budget_configs" ADD CONSTRAINT "daily_budget_configs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
