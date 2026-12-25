-- When a memory stops being used; null (every existing row) = it never does.
ALTER TABLE "ai_memories" ADD COLUMN "expires_at" TIMESTAMPTZ(6);
