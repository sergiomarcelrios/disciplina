/*
 * Prototype state_v5 import schema (task 12a.1).
 *
 * The prototype (the original prototype line 22) stores state
 * as a single JSON blob under the key `disciplina_state_v5`. This
 * schema validates what the user uploads — permissive on the tail of
 * fields we don't migrate in this pass (routines, supplements,
 * bloodwork, protocol, photos, health, witness), strict on the core:
 * profile, identities, habits, logs, reviews, weeklyReviews,
 * weeklyEssays.
 *
 * Tail-skipped categories still pass through validation so a user
 * with a full export can upload without a pre-trim — we just don't
 * write those tables in this phase.
 */

import { z } from "zod";

const DATE_KEY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const HHMM = z.string().regex(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/);

// Prototype uses Sunday=0 indexing; import paths convert to our
// ISO 1..7 during apply. Accept both 0-6 and 1-7 to ease migration
// from older export snapshots.
const DOW_LENIENT = z.number().int().min(0).max(7);

const frequencyImport = z.discriminatedUnion("type", [
  z.object({ type: z.literal("daily") }),
  z.object({ type: z.literal("weekdays") }),
  z.object({
    type: z.literal("custom_days"),
    daysOfWeek: z.array(DOW_LENIENT).min(1).max(7),
  }),
  z.object({
    type: z.literal("times_per_week"),
    timesPerWeek: z.number().int().min(1).max(7),
  }),
]);

const importIdentity = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  createdAt: z.number().int().optional(),
});

const importHabit = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1).max(200),
    type: z.enum(["boolean", "binary", "quantitative"]).default("boolean"),
    unit: z.string().nullable().optional(),
    target: z.number().int().positive().nullable().optional(),
    frequency: frequencyImport.default({ type: "daily" }),
    scheduledTime: HHMM.nullable().optional(),
    scheduledTimeByDay: z.record(z.string(), HHMM).nullable().optional(),
    durationMinutes: z.number().int().positive().nullable().optional(),
    pausedAt: z.number().int().nullable().optional(),
    identityId: z.string().nullable().optional(),
    identityIds: z.array(z.string().min(1)).default([]),
    why: z.string().default(""),
    howToStart: z.string().default(""),
    keepGoing: z.string().default(""),
    sessionPlan: z.string().nullable().optional(),
    createdAt: z.number().int().optional(),
  })
  .passthrough();

const importLog = z
  .object({
    habitId: z.string().min(1),
    dateKey: DATE_KEY,
    ts: z.number().int().optional(),
    completed: z.boolean().default(false),
    quantity: z.number().int().min(0).nullable().optional(),
    frictionReason: z.string().nullable().optional(),
  })
  .passthrough();

// Prototype daily reviews map 1:1 onto Prisma DailyReview: three
// optional free-text fields. Legacy `text` kept as a passthrough for
// pre-v5 exports; we don't migrate it in this phase.
const importReview = z
  .object({
    dateKey: DATE_KEY,
    didWell: z.string().nullable().optional(),
    fellShort: z.string().nullable().optional(),
    tomorrow: z.string().nullable().optional(),
    ts: z.number().int().optional(),
  })
  .passthrough();

// Prototype WeeklyReview: { answers: { [prompt]: answer } }. Keys are
// the human-readable prompts in WEEKLY_PROMPTS verbatim.
const importWeeklyReview = z
  .object({
    weekKey: DATE_KEY,
    answers: z.record(z.string(), z.string()).default({}),
    ts: z.number().int().optional(),
  })
  .passthrough();

const importWeeklyEssay = z
  .object({
    weekKey: DATE_KEY,
    text: z.string().default(""),
    version: z.number().int().min(1).default(1),
    createdAt: z.number().int().optional(),
  })
  .passthrough();

const importProfile = z
  .object({
    name: z.string().nullable().optional(),
    narrative: z.string().nullable().optional(),
    coachingTone: z.enum(["gentle", "balanced", "direct"]).nullable().optional(),
    coachingNote: z.string().nullable().optional(),
    commitmentHorizon: z.enum(["week", "month", "year", "decade", "unclear"]).nullable().optional(),
    skipped: z.boolean().optional(),
    migrated: z.boolean().optional(),
    completedAt: z.number().int().nullable().optional(),
    startedAt: z.number().int().nullable().optional(),
  })
  .passthrough();

export const importStateSchema = z
  .object({
    profile: importProfile.nullable().optional(),
    identities: z.array(importIdentity).default([]),
    habits: z.array(importHabit).default([]),
    // Logs + reviews + essays use prototype map-by-key shapes. We
    // accept either the original Record<string, T> or an already-
    // flattened T[] (some users may have pre-processed).
    logs: z.union([z.record(z.string(), importLog), z.array(importLog)]).default({}),
    reviews: z.union([z.record(z.string(), importReview), z.array(importReview)]).default({}),
    weeklyReviews: z
      .union([z.record(z.string(), importWeeklyReview), z.array(importWeeklyReview)])
      .default({}),
    weeklyEssays: z
      .union([z.record(z.string(), importWeeklyEssay), z.array(importWeeklyEssay)])
      .default({}),
  })
  .passthrough();

export type ImportState = z.infer<typeof importStateSchema>;
export type ImportHabit = z.infer<typeof importHabit>;
export type ImportLog = z.infer<typeof importLog>;
export type ImportReview = z.infer<typeof importReview>;
export type ImportWeeklyReview = z.infer<typeof importWeeklyReview>;
export type ImportWeeklyEssay = z.infer<typeof importWeeklyEssay>;
export type ImportIdentity = z.infer<typeof importIdentity>;
export type ImportProfile = z.infer<typeof importProfile>;

// ── Helpers ────────────────────────────────────────────────────────

/** Prototype Sunday=0 → our ISO Mon=1..Sun=7. Caller must also do this */
export function protoDowToIso(d: number): number {
  // Already ISO? Pass through.
  if (d >= 1 && d <= 7) return d;
  // Prototype Sunday=0 → ISO Sunday=7, others shift by one.
  return d === 0 ? 7 : d;
}

/** Flatten a map-or-array container of T into T[]. */
export function flatten<T>(v: Record<string, T> | T[]): T[] {
  return Array.isArray(v) ? v : Object.values(v);
}
