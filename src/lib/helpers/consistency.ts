/*
 * Consistency + friction helpers — the "how is this habit going?" layer.
 *
 * Both helpers walk back `days` calendar days from `refDate` in the user's
 * TZ, honor `pausedAt` as a denominator gate, and use a `LogLookup` so the
 * caller (typically Today/Becoming) controls log retrieval.
 *
 * Shape choices worth defending:
 *   - `frictionSummary` returns a reason *id*, not a human label. Label
 *     lookup belongs at the display site — keeps this module free of UI
 *     constants and of the FRICTION_OPTIONS import cycle.
 *   - `consistency` returns the same record shape for both branches
 *     (calendar-frequency vs times_per_week) so UI code can render a single
 *     pill without special-casing the cadence.
 */
import { isHabitDone } from "./completion";
import { daysAgoIn, dateKeyFor } from "./dates";
import { isScheduledForDate } from "./schedule";
import type { HabitForStats, LogLookup } from "./types";

export interface ConsistencyResult {
  /** 0–100. Rounded integer. 0 when no eligible days in the window. */
  pct: number;
  /** Count of completed days within the window. */
  done: number;
  /** Denominator: scheduled-and-unpaused days (or active days for tpw). */
  logged: number;
  /** The raw `days` input, for display ("last 30 days"). */
  total: number;
}

/**
 * Walks `days` past days back from `refDate` and computes a completion pct.
 * Branches:
 *   - `times_per_week`: target scales with active (unpaused) days. Formula:
 *     `expected = activeDays * target / 7`; pct capped at 100.
 *   - everything else: denominator is scheduled-and-unpaused days; missing
 *     days count as unmet.
 */
export function consistency(
  habit: HabitForStats,
  lookup: LogLookup,
  days: number,
  tz: string,
  refDate: Date = new Date(),
): ConsistencyResult {
  if (habit.frequency.type === "times_per_week") {
    const target = habit.frequency.timesPerWeek;
    let completions = 0;
    let activeDays = 0;
    for (let i = 0; i < days; i++) {
      const d = daysAgoIn(i, tz, refDate);
      if (habit.pausedAt && d.getTime() >= habit.pausedAt.getTime()) continue;
      activeDays++;
      const log = lookup(habit.id, dateKeyFor(d, tz));
      if (log && isHabitDone(habit, log)) completions++;
    }
    const expected = Math.max(0.1, (activeDays * target) / 7);
    const pct = activeDays > 0 ? Math.min(100, Math.round((completions / expected) * 100)) : 0;
    return { pct, done: completions, logged: activeDays, total: days };
  }

  let scheduled = 0;
  let done = 0;
  for (let i = 0; i < days; i++) {
    const d = daysAgoIn(i, tz, refDate);
    if (habit.pausedAt && d.getTime() >= habit.pausedAt.getTime()) continue;
    if (!isScheduledForDate(habit.frequency, d, tz)) continue;
    scheduled++;
    const log = lookup(habit.id, dateKeyFor(d, tz));
    if (log && isHabitDone(habit, log)) done++;
  }
  return {
    pct: scheduled > 0 ? Math.round((done / scheduled) * 100) : 0,
    done,
    logged: scheduled,
    total: days,
  };
}

export interface FrictionSummaryResult {
  /** Count of skip logs (completed=false) in the window on scheduled days. */
  misses: number;
  /** Reason id with the highest tally, or null when no tagged skips. */
  topReasonId: string | null;
  /** Occurrences of `topReasonId`; 0 when there is none. */
  topCount: number;
}

/**
 * What's the typical friction behind misses on this habit?
 *
 * Returns the raw reason *id* (not the human label) so this module stays
 * decoupled from display constants. Callers map the id to a label at the
 * render site via FRICTION_OPTIONS.
 */
export function frictionSummary(
  habit: HabitForStats,
  lookup: LogLookup,
  days: number,
  tz: string,
  refDate: Date = new Date(),
): FrictionSummaryResult {
  const reasons: Record<string, number> = {};
  let misses = 0;
  for (let i = 0; i < days; i++) {
    const d = daysAgoIn(i, tz, refDate);
    if (habit.pausedAt && d.getTime() >= habit.pausedAt.getTime()) continue;
    if (!isScheduledForDate(habit.frequency, d, tz)) continue;
    const log = lookup(habit.id, dateKeyFor(d, tz));
    if (!log || log.completed) continue;
    misses++;
    if (log.frictionReason) {
      reasons[log.frictionReason] = (reasons[log.frictionReason] ?? 0) + 1;
    }
  }
  const ranked = Object.entries(reasons).sort(([, a], [, b]) => b - a);
  const top = ranked[0];
  return {
    misses,
    topReasonId: top ? top[0] : null,
    topCount: top ? top[1] : 0,
  };
}
