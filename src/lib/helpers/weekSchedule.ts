import { addDays, format, parseISO } from "date-fns";
import { fromZonedTime } from "date-fns-tz";

import { shouldShowOnDate } from "./frequency";
import { getScheduledTimeForDate } from "./schedule";
import type { HabitForSchedule, HabitForStats, LogLookup } from "./types";

/*
 * Week-schedule helper (task 10.1).
 *
 * Given a weekKey (ISO Monday "YYYY-MM-DD"), a list of habits, and a
 * lookup for logs, compute the seven-day grid the This Week view
 * renders — one entry per day, each carrying the habits scheduled
 * for that day (resolved scheduledTime, log if present) sorted by
 * time-of-day.
 *
 * Pure function. Reuses `shouldShowOnDate` for visibility and
 * `getScheduledTimeForDate` for per-day override resolution, both
 * timezone-aware per D6 + D13.
 */

export interface WeekDayHabitEntry<Habit extends HabitForSchedule & HabitForStats> {
  habit: Habit;
  /** "HH:MM" for this specific day, or null if the habit has no time. */
  time: string | null;
  /** Stable sort key — hh*60+mm, or Number.POSITIVE_INFINITY when time is null. */
  timeMinutes: number;
}

export interface WeekDay<Habit extends HabitForSchedule & HabitForStats> {
  dateKey: string;
  /** ISO day-of-week for this day: 1=Mon..7=Sun. */
  isoDow: number;
  habits: WeekDayHabitEntry<Habit>[];
}

/**
 * Compose the week's 7-day schedule.
 *
 * `habits` must satisfy BOTH `HabitForSchedule` (time-of-day resolution)
 * and `HabitForStats` (pause / type / target for visibility). The public
 * `HabitDto` type matches these via structural typing — tests construct
 * partial fixtures, so the constraint lives at the helper signature.
 */
export function buildWeekSchedule<Habit extends HabitForSchedule & HabitForStats>(
  weekKey: string,
  habits: readonly Habit[],
  lookup: LogLookup,
  tz: string,
): WeekDay<Habit>[] {
  const dateKeys = weekKeyToDateKeys(weekKey);
  const out: WeekDay<Habit>[] = [];

  for (let i = 0; i < 7; i++) {
    const dk = dateKeys[i]!;
    const isoDow = (i + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
    // Each day's reference Date is the user's local midnight on that
    // calendar day — so frequency / schedule math stays in the user's
    // wall clock regardless of server UTC.
    const localMidnight = fromZonedTime(parseISO(`${dk}T00:00:00`), tz);

    const entries: WeekDayHabitEntry<Habit>[] = [];
    for (const habit of habits) {
      if (!shouldShowOnDate(habit, lookup, localMidnight, tz)) continue;
      const time = getScheduledTimeForDate(habit, localMidnight, tz);
      entries.push({
        habit,
        time,
        timeMinutes: time ? timeToMinutes(time) : Number.POSITIVE_INFINITY,
      });
    }

    entries.sort((a, b) => a.timeMinutes - b.timeMinutes);

    out.push({ dateKey: dk, isoDow, habits: entries });
  }

  return out;
}

/**
 * The 7 dateKeys (Mon..Sun) that make up the given weekKey. `weekKey`
 * is already an ISO Monday; we just lay down six more days in UTC
 * calendar time. No timezone math needed because we're counting
 * calendar days, not wall-clock seconds.
 */
export function weekKeyToDateKeys(weekKey: string): string[] {
  const monday = parseISO(`${weekKey}T00:00:00`);
  return Array.from({ length: 7 }, (_, i) => format(addDays(monday, i), "yyyy-MM-dd"));
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return Number.POSITIVE_INFINITY;
  return (h ?? 0) * 60 + (m ?? 0);
}

/** ISO day-of-week short label, 1=Mon..7=Sun. */
export const ISO_DOW_SHORT: readonly string[] = [
  "",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;
