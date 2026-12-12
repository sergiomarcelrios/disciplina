import { z } from "zod";

/*
 * Routine input schema (task 9.1).
 *
 * Each step is a time-of-day plus a named action; optional linked
 * habitId auto-logs that habit on "continue" during the runner. The
 * prototype had this shape flat under `{ optimizeFor, steps[] }`; we
 * preserve it.
 */

const HHMM = z.string().regex(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/, {
  message: "time must be HH:MM (24-hour)",
});

export const routineTypeSchema = z.enum(["morning", "evening"]);
export type RoutineType = z.infer<typeof routineTypeSchema>;

export const routineStepSchema = z.object({
  time: HHMM,
  duration: z.number().int().min(1).max(240),
  action: z.string().min(1).max(200),
  why: z.string().max(500).default(""),
  habitId: z.string().nullable().optional(),
});

export const createRoutineSchema = z.object({
  type: routineTypeSchema,
  optimizeFor: z.array(z.string().min(1).max(64)).max(10).default([]),
  steps: z.array(routineStepSchema).min(1).max(16),
});

export const updateRoutineSchema = createRoutineSchema.partial({
  optimizeFor: true,
  steps: true,
});

export type RoutineStep = z.infer<typeof routineStepSchema>;
export type CreateRoutineInput = z.infer<typeof createRoutineSchema>;
