-- Milo mood on in-app notifications + cached AI narrative results (reports / budgets / shopping).

ALTER TABLE "notifications" ADD COLUMN "milo_mood" VARCHAR(20);

CREATE TABLE "ai_insight_cache" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "scope_key" VARCHAR(80) NOT NULL,
    "data_hash" CHAR(64) NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_insight_cache_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_insight_cache_user_id_kind_scope_key_data_hash_key"
    ON "ai_insight_cache"("user_id", "kind", "scope_key", "data_hash");

CREATE INDEX "ai_insight_cache_user_id_kind_scope_key_idx"
    ON "ai_insight_cache"("user_id", "kind", "scope_key");

ALTER TABLE "ai_insight_cache"
    ADD CONSTRAINT "ai_insight_cache_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
