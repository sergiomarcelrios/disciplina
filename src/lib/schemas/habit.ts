/*
 * Habit input validation per ARCHITECTURE.md §3 invariants.
 *
 * Critical:
 *   - `frequency` is a discriminated union (D11 / ARCH §3 invariant 3).
 *   - `type=quantitative` requires `unit` + `target`. Enforced via refine().
 *   - `scheduledTimeByDay` keys are ISO day-of-week strings ("1".."7") per D6.
 */
import { z } from "zod";

const HHMM = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, {
  message: "Time must be HH:MM in 24-hour format",
});
const ISO_DAY = z.number().int().min(1).max(7); // Mon=1..Sun=7

export const frequencySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("daily") }),
  z.object({ type: z.literal("weekdays") }),
  z.object({
    type: z.literal("custom_days"),
    daysOfWeek: z.array(ISO_DAY).min(1).max(7),
  }),
  z.object({
    type: z.literal("times_per_week"),
    timesPerWeek: z.number().int().min(1).max(7),
  }),
]);

export type Frequency = z.infer<typeof frequencySchema>;

export const habitTypeSchema = z.enum(["boolean", "quantitative"]);

const habitBaseSchema = z.object({
  name: z.string().min(1).max(120),
  identityIds: z.array(z.string().min(1)).min(1).max(10),
  type: habitTypeSchema,
  unit: z.string().min(1).max(40).nullable(),
  target: z.number().int().positive().nullable(),
  frequency: frequencySchema,
  why: z.string().max(2000).default(""),
  howToStart: z.string().max(2000).default(""),
  keepGoing: z.string().max(2000).default(""),
  durationMinutes: z.number().int().positive().nullable().optional(),
  scheduledTime: HHMM.nullable().optional(),
  // Per-day schedule overrides; keys are stringified ISO day-of-week.
  // Zod v4 reading note: `z.record(enum, value)` requires *every* enum
  // key in the input — any omission fails with "expected string,
  // received undefined". A habit like a Mon/Wed/Fri workout only stores
  // {1,3,5}, so we use `.partialRecord` to allow subsets. The DTO
  // schema (`habitDtoSchema` in api-today.ts) uses the same primitive
  // for the same reason.
  scheduledTimeByDay: z
    .partialRecord(z.enum(["1", "2", "3", "4", "5", "6", "7"]), HHMM)
    .nullable()
    .optional(),
});

/** quantitative ⇒ unit + target. Enforced as a refinement. */
export const createHabitSchema = habitBaseSchema.refine(
  (h) => h.type !== "quantitative" || (h.unit != null && h.target != null),
  {
    message: "Quantitative habits must have unit and target",
    path: ["type"],
  },
);

/** Updates can be partial but the same invariant must hold across the merged shape. */
export const updateHabitSchema = habitBaseSchema.partial();

export type CreateHabitInput = z.infer<typeof createHabitSchema>;
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>;
