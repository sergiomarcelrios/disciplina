/*
 * Frequency-aware display + "should this row appear today" logic.
 *
 * Layers on top of schedule.ts: schedule.ts answers calendar-eligibility,
 * this file answers "is this habit live, due today, and not already capped?"
 * Callers in Phase 3's Today view pass a pre-built LogLookup so the caller
 * controls how logs are fetched (Map, DB, cache).
 */
import type { Frequency } from "@/lib/schemas/habit";
import { isHabitDone } from "./completion";
import { dateKeyFor, weekDateKeys } from "./dates";
import { isScheduledForDate } from "./schedule";
import type { HabitForStats, LogLookup } from "./types";

// Single-letter labels indexed by ISO day-of-week (index 0 unused).
// Matches the prototype's minimal UI; Sat/Sun collide on "S" by design.
const ISO_DOW_LABELS: readonly string[] = ["", "M", "T", "W", "T", "F", "S", "S"] as const;

/**
 * Human-friendly label for the habit's cadence.
 *   daily                                 → "daily"
 *   weekdays                              → "weekdays"
 *   custom_days [1,3,5]                   → "M W F"
 *   custom_days [1..7]                    → "daily" (all seven collapses)
 *   times_per_week { timesPerWeek: 3 }    → "3x / week"
 */
export function describeFrequency(f: Frequency): string {
  switch (f.type) {
    case "daily":
      return "daily";
    case "weekdays":
      return "weekdays";
    case "times_per_week":
      return `${f.timesPerWeek}x / week`;
    case "custom_days": {
      const days = [...f.daysOfWeek].sort((a, b) => a - b);
      if (days.length === 7) return "daily";
      return days.map((d) => ISO_DOW_LABELS[d]).join(" ");
    }
  }
}

/**
 * Count days in the ISO week (Mon..Sun) containing `refDate` on which the
 * habit was completed, as defined by `isHabitDone` — so a partial-quantity
 * log on a quantitative habit does NOT count toward the weekly cap.
 */
export function timesCompletedThisWeek(
  habit: HabitForStats,
  lookup: LogLookup,
  refDate: Date,
  tz: string,
): number {
  let count = 0;
  for (const dateKey of weekDateKeys(refDate, tz)) {
    const log = lookup(habit.id, dateKey);
    if (log && isHabitDone(habit, log)) count++;
  }
  return count;
}

/**
 * Does this habit's row belong on Today for this date?
 *
 * Rules:
 *   1. A paused habit is always hidden.
 *   2. For `times_per_week`: visible if there's already a log today (so the
 *      user can see/edit their choice) OR the weekly cap isn't yet hit.
 *   3. Otherwise defers to `isScheduledForDate` (pure calendar check).
 */
export function shouldShowOnDate(
  habit: HabitForStats,
  lookup: LogLookup,
  date: Date,
  tz: string,
): boolean {
  if (habit.pausedAt) return false;

  if (habit.frequency.type === "times_per_week") {
    const hasLogToday = lookup(habit.id, dateKeyFor(date, tz)) != null;
    if (hasLogToday) return true;
    return timesCompletedThisWeek(habit, lookup, date, tz) < habit.frequency.timesPerWeek;
  }

  return isScheduledForDate(habit.frequency, date, tz);
}
