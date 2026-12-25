-- Per-user appearance settings (light/dark/system mode and accent colour preset).
ALTER TABLE "users"
  ADD COLUMN "theme_mode" VARCHAR(16) NOT NULL DEFAULT 'system',
  ADD COLUMN "accent_color" VARCHAR(16) NOT NULL DEFAULT 'blue';
