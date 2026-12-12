/*
 * Wire contract for GET /api/today.
 *
 * Parsed on BOTH sides: the server parses its built response through these
 * schemas before sending (catches regressions during schema evolution), and
 * the client parses on receive (catches server/client drift). The cost is
 * one allocation per call; the benefit is that drift explodes at the parse
 * step with a precise Zod error instead of silently corrupting downstream
 * helpers that assume shape invariants.
 *
 * All invariants mirrored from the DB (CHECK constraints + Prisma shapes)
 * are re-asserted here as refinements — defense in depth.
 */
import { z } from "zod";
import { frequencySchema, habitTypeSchema } from "./habit";

const HHMM = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, {
  message: "Time must be HH:MM in 24-hour format",
});
const DATE_KEY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
  message: "dateKey must be YYYY-MM-DD",
});
const ISO_TS = z.string().datetime({ offset: false });

const identityDtoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  isPrimary: z.boolean(),
});

export const habitDtoSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1).max(120),
    type: habitTypeSchema,
    unit: z.string().nullable(),
    target: z.number().int().positive().nullable(),
    frequency: frequencySchema,
    scheduledTime: HHMM.nullable(),
    // Per-day overrides. Any non-empty subset of ISO dow keys "1".."7".
    // `partialRecord` (Zod v4) allows subsets; plain `record(enum, ...)`
    // would require every key to be present.
    scheduledTimeByDay: z
      .partialRecord(z.enum(["1", "2", "3", "4", "5", "6", "7"]), HHMM)
      .nullable(),
    durationMinutes: z.number().int().positive().nullable(),
    /** ISO UTC timestamp, or null when the habit is active. */
    pausedAt: ISO_TS.nullable(),
    identities: z.array(identityDtoSchema).min(1),
    // Context fields — surfaced by the CRUD responses (Phase 4.8) +
    // consumed by EditHabitModal / HabitInfoModal. The Today loader
    // populates them too; consumers that don't care (HabitRow today)
    // ignore them.
    why: z.string(),
    howToStart: z.string(),
    keepGoing: z.string(),
    /** Cached Claude-generated plan (Phase 4.11). Null when never generated. */
    sessionPlan: z.string().nullable(),
  })
  .refine((h) => h.type !== "quantitative" || (h.unit != null && h.target != null), {
    message: "Quantitative habits must have unit and target",
    path: ["type"],
  });

export const logDtoSchema = z
  .object({
    id: z.string().min(1),
    habitId: z.string().min(1),
    dateKey: DATE_KEY,
    ts: ISO_TS,
    completed: z.boolean(),
    quantity: z.number().int().min(0).nullable(),
    frictionReason: z.string().min(1).nullable(),
  })
  .refine((l) => l.completed === true || l.frictionReason != null, {
    message: "Skipped logs must carry a frictionReason",
    path: ["frictionReason"],
  });

export const todayDataSchema = z.object({
  habits: z.array(habitDtoSchema),
  logs: z.array(logDtoSchema),
});

export type HabitDto = z.infer<typeof habitDtoSchema>;
export type LogDto = z.infer<typeof logDtoSchema>;
export type IdentityDto = z.infer<typeof identityDtoSchema>;
export type TodayData = z.infer<typeof todayDataSchema>;
