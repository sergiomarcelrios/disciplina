import "server-only";

import { addDays, addMinutes, format, parse } from "date-fns";
import { fromZonedTime } from "date-fns-tz";

import { dateKeyFor } from "@/lib/helpers/dates";
import { isScheduledForDate } from "@/lib/helpers/schedule";
import type { Frequency } from "@/lib/schemas/habit";

/*
 * Push scheduling helpers (Phase 8).
 *
 * Converts a habit's local-time schedule into the next UTC instant
 * the reminder should fire. Used by the habit CRUD endpoints when
 * emitting `habit.scheduled` events, and by the reminder function
 * itself when computing the NEXT occurrence after it fires.
 */

export interface HabitScheduleInputs {
  /** "HH:MM" in user tz, or null = no schedule → don't emit events. */
  scheduledTime: string | null;
  /**
   * Per-day override: { "1": "06:30", "5": "07:00" } — keys are
   * ISO day-of-week strings ("1" = Mon, "7" = Sun). Null when no
   * per-day shaping is configured.
   */
  scheduledTimeByDay: Record<string, string> | null;
  frequency: Frequency;
  pausedAt: Date | null;
}

/**
 * Return the next UTC instant the habit should fire, or null when no
 * schedule applies (no scheduledTime, or the habit is paused). Search
 * window: up to 14 days out. If no scheduled day is eligible within
 * that window the function returns null — callers should skip event
 * emission for that habit.
 *
 * `from` defaults to "now" but can be injected for tests and for
 * computing the NEXT occurrence after a fire (pass completedAt + a
 * small buffer so we don't loop on the same minute).
 */
export function nextReminderAt(
  inputs: HabitScheduleInputs,
  timezone: string,
  from: Date = new Date(),
): Date | null {
  if (inputs.pausedAt) return null;
  if (!inputs.scheduledTime && !inputs.scheduledTimeByDay) return null;

  // Start searching at tomorrow if today's slot has already passed.
  // Otherwise today is still a candidate — but only if its HH:MM is
  // strictly in the future.
  for (let daysAhead = 0; daysAhead < 14; daysAhead++) {
    const candidateDate = addDays(from, daysAhead);
    if (!isScheduledForDate(inputs.frequency, candidateDate, timezone)) continue;
    const hhmm = resolveHHMM(inputs, candidateDate, timezone);
    if (!hhmm) continue;
    const fireUtc = wallClockToUtc(candidateDate, hhmm, timezone);
    if (daysAhead === 0 && fireUtc.getTime() <= from.getTime()) continue;
    return fireUtc;
  }
  return null;
}

export function resolveHHMM(
  inputs: Pick<HabitScheduleInputs, "scheduledTime" | "scheduledTimeByDay">,
  date: Date,
  timezone: string,
): string | null {
  const isoDow = isoDayOfWeek(date, timezone);
  const override = inputs.scheduledTimeByDay?.[String(isoDow)];
  return override ?? inputs.scheduledTime ?? null;
}

function isoDayOfWeek(date: Date, timezone: string): number {
  const dayName = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
  }).format(date);
  const map: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  return map[dayName] ?? 0;
}

function wallClockToUtc(date: Date, hhmm: string, timezone: string): Date {
  const dateKey = dateKeyFor(date, timezone);
  const combined = parse(`${dateKey} ${hhmm}`, "yyyy-MM-dd HH:mm", new Date());
  // `fromZonedTime` converts a wall-clock local time to UTC —
  // opposite of `toZonedTime` which goes UTC → local.
  return fromZonedTime(combined, timezone);
}

/**
 * Nudge past the given instant by `minutes` so the "next occurrence"
 * search doesn't return the slot we just fired. Used right after a
 * successful send when scheduling the next reminder.
 */
export function afterFireBuffer(ts: Date, minutes = 1): Date {
  return addMinutes(ts, minutes);
}

export function formatScheduledAtForLog(ts: Date): string {
  return format(ts, "yyyy-MM-dd HH:mm:ss");
}
