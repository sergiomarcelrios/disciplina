-- CHECK constraints not expressible in the Prisma DSL.
-- Source of truth for these invariants is docs/ARCHITECTURE.md §3 and the
-- Zod schemas in src/lib/schemas/* (defense in depth).

-- 1. HabitLog.completed = false ⇒ frictionReason IS NOT NULL
ALTER TABLE "HabitLog"
  ADD CONSTRAINT "habit_log_skip_requires_reason"
  CHECK ("completed" = true OR "frictionReason" IS NOT NULL);

-- 2. Habit.type = 'quantitative' ⇒ unit + target both non-null
ALTER TABLE "Habit"
  ADD CONSTRAINT "habit_quantitative_requires_unit_target"
  CHECK (
    "type" <> 'quantitative'
    OR ("unit" IS NOT NULL AND "target" IS NOT NULL)
  );

-- 3. Witness: exactly one of presetId or connectedUserId is set
--    (mock witness ↔ real witness)
ALTER TABLE "Witness"
  ADD CONSTRAINT "witness_preset_xor_connected"
  CHECK (
    ("presetId" IS NOT NULL AND "connectedUserId" IS NULL)
    OR ("presetId" IS NULL AND "connectedUserId" IS NOT NULL)
  );

-- 4. Habit.scheduledTime is HH:MM format when set
ALTER TABLE "Habit"
  ADD CONSTRAINT "habit_scheduled_time_hhmm"
  CHECK (
    "scheduledTime" IS NULL
    OR "scheduledTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  );

-- 5. dateKey columns must be valid YYYY-MM-DD strings (cheap regex check;
--    real validation happens in the dateKeyFor() helper at insert time)
ALTER TABLE "HabitLog"
  ADD CONSTRAINT "habit_log_date_key_format"
  CHECK ("dateKey" ~ '^\d{4}-\d{2}-\d{2}$');

ALTER TABLE "DailyReview"
  ADD CONSTRAINT "daily_review_date_key_format"
  CHECK ("dateKey" ~ '^\d{4}-\d{2}-\d{2}$');

ALTER TABLE "Photo"
  ADD CONSTRAINT "photo_date_key_format"
  CHECK ("dateKey" ~ '^\d{4}-\d{2}-\d{2}$');

ALTER TABLE "DailyMetric"
  ADD CONSTRAINT "daily_metric_date_key_format"
  CHECK ("dateKey" ~ '^\d{4}-\d{2}-\d{2}$');

ALTER TABLE "WeeklyReview"
  ADD CONSTRAINT "weekly_review_week_key_format"
  CHECK ("weekKey" ~ '^\d{4}-\d{2}-\d{2}$');

ALTER TABLE "WeeklyEssay"
  ADD CONSTRAINT "weekly_essay_week_key_format"
  CHECK ("weekKey" ~ '^\d{4}-\d{2}-\d{2}$');
