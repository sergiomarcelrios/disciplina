/*
 * Minimal shapes consumed by schedule/frequency/consistency helpers.
 *
 * Helpers deliberately take the narrowest type they need rather than full
 * Prisma models — keeps tests fixture-light and decouples logic from the
 * storage layer.
 */
import type { Frequency } from "@/lib/schemas/habit";

/** Log fields the stats helpers actually read. */
export interface LogForStats {
  completed: boolean;
  /** Required for quantitative habits; null for boolean. Used by
   *  `isHabitDone` to distinguish partial vs target-meeting logs. */
  quantity: number | null;
  frictionReason: string | null;
}

/**
 * Log lookup function.
 *
 * Callers decide how to resolve a `(habitId, dateKey)` pair — typically a
 * `Map` built from a batched Prisma query, but the helpers don't care. This
 * indirection lets us back the lookup with caching, partial prefetch, or a
 * stream without widening every helper signature.
 */
export type LogLookup = (habitId: string, dateKey: string) => LogForStats | undefined;

/** Shape `getScheduledTimeForDate` + `isScheduledForDate` read from a habit. */
export interface HabitForSchedule {
  scheduledTime: string | null;
  /** Keys are stringified ISO day-of-week ("1".."7") per D6. */
  scheduledTimeByDay: Record<string, string> | null;
  frequency: Frequency;
}

/** Shape the frequency + consistency helpers read from a habit. */
export interface HabitForStats {
  id: string;
  /** Boolean or quantitative; drives completion semantics via `isHabitDone`. */
  type: "boolean" | "quantitative";
  /** Target for quantitative habits; null for boolean. */
  target: number | null;
  frequency: Frequency;
  /** `null` when the habit is active; a Date when it was paused. */
  pausedAt: Date | null;
}
