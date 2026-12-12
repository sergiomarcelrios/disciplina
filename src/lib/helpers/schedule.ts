/*
 * Schedule-aware helpers.
 *
 * All day-of-week numbers are ISO 1=Mon..7=Sun per D6. Callers that receive
 * a raw JS `date.getDay()` must convert via `isoDayOfWeek(date, tz)` from
 * this module — never consume `getDay()` directly downstream.
 */
import { formatInTimeZone } from "date-fns-tz";

import type { Frequency } from "@/lib/schemas/habit";
import type { HabitForSchedule } from "./types";

const ALL_DAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7] as const;
const WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5] as const;

/**
 * ISO day-of-week ("1".."7", Mon..Sun) of `date` in the user's TZ.
 * Internal — exported callers should use the higher-level helpers below
 * so they can't accidentally consume a server-local day-of-week.
 */
function isoDayOfWeekKey(date: Date, tz: string): string {
  return formatInTimeZone(date, tz, "i");
}

/**
 * Days this frequency is scheduled on, in ISO day-of-week (1=Mon..7=Sun).
 * `times_per_week` is eligible every day (the completion cap decides whether
 * it shows); the per-day time editor uses this to render relevant inputs.
 */
export function getScheduledDays(frequency: Frequency): number[] {
  switch (frequency.type) {
    case "daily":
    case "times_per_week":
      return [...ALL_DAYS];
    case "weekdays":
      return [...WEEKDAYS];
    case "custom_days":
      return [...frequency.daysOfWeek].sort((a, b) => a - b);
  }
}

/**
 * Time-of-day a habit is scheduled for on a specific date in the user's TZ.
 * Per-day overrides (`scheduledTimeByDay`, keyed by ISO dow "1".."7") win
 * over the default (`scheduledTime`). Empty-string overrides are treated
 * as absent. Returns `null` when neither resolves.
 */
export function getScheduledTimeForDate(
  habit: HabitForSchedule,
  date: Date,
  tz: string,
): string | null {
  const override = habit.scheduledTimeByDay?.[isoDayOfWeekKey(date, tz)];
  if (override) return override;
  return habit.scheduledTime ?? null;
}

/**
 * Is this habit eligible to run on this calendar day?
 * Pure calendar check — does NOT consult `pausedAt` or completion state.
 * Callers that care about "should this row appear today" go through
 * `shouldShowOnDate` in frequency.ts, which layers on those concerns.
 */
export function isScheduledForDate(frequency: Frequency, date: Date, tz: string): boolean {
  switch (frequency.type) {
    case "daily":
    case "times_per_week":
      return true;
    case "weekdays": {
      const iso = Number(isoDayOfWeekKey(date, tz));
      return iso >= 1 && iso <= 5;
    }
    case "custom_days":
      return frequency.daysOfWeek.includes(Number(isoDayOfWeekKey(date, tz)));
  }
}
