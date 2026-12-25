-- Optional profile birth date; drives the auto-added "Sinh nhật của bạn" calendar events.
ALTER TABLE "users" ADD COLUMN "birth_date" DATE;
