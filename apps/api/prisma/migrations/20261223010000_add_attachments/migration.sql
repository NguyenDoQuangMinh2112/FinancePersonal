-- D13 private attachments on transactions and events (API §5.6).

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "transaction_id" UUID,
    "event_id" UUID,
    "original_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "checksum_sha256" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "attachments_size_chk" CHECK ("size_bytes" > 0 AND "size_bytes" <= 5242880),
    CONSTRAINT "attachments_single_owner_chk" CHECK ((("transaction_id" IS NOT NULL)::int + ("event_id" IS NOT NULL)::int) = 1)
);

-- CreateIndex
CREATE UNIQUE INDEX "attachments_storage_key_key" ON "attachments"("storage_key");

-- CreateIndex
CREATE INDEX "attachments_user_id_deleted_at_idx" ON "attachments"("user_id", "deleted_at");

-- Active attachments per owner (listing + the 5-per-owner limit).
CREATE INDEX "attachments_transaction_active_idx" ON "attachments" ("transaction_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "attachments_event_active_idx" ON "attachments" ("event_id") WHERE "deleted_at" IS NULL;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Composite ownership foreign keys (MATCH SIMPLE skips the unset owner id)
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_transaction_user_fk" FOREIGN KEY ("transaction_id", "user_id") REFERENCES "transactions"("id", "user_id") ON DELETE RESTRICT;
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_event_user_fk" FOREIGN KEY ("event_id", "user_id") REFERENCES "events"("id", "user_id") ON DELETE RESTRICT;
