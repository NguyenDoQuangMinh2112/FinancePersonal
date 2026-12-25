-- pgvector: built into docker/db for local use, preinstalled on Neon.
CREATE EXTENSION IF NOT EXISTS vector;

-- What the user agreed Milo may remember (GET/PUT/DELETE /ai/memories).
CREATE TYPE "ai_memory_category" AS ENUM ('PREFERENCE', 'RULE', 'GOAL_CONTEXT', 'HABIT');
CREATE TYPE "ai_memory_source" AS ENUM ('USER_EXPLICIT', 'ASSISTANT_CONFIRMED');

CREATE TABLE "ai_memories" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "key" VARCHAR(80) NOT NULL,
    "value" VARCHAR(300) NOT NULL,
    "category" "ai_memory_category" NOT NULL,
    "source" "ai_memory_source" NOT NULL,
    "consent_at" TIMESTAMPTZ(6) NOT NULL,
    "embedding" vector,
    "embedding_model" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ai_memories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_memories_user_id_key_key" ON "ai_memories"("user_id", "key");

ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
