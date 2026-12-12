"use client";

import { useEffect, useRef } from "react";

import type { HabitDto } from "@/lib/schemas/api-today";
import { dateKeyFor } from "@/lib/helpers/dates";
import { isScheduledForDate } from "@/lib/helpers/schedule";
import type { HabitForSchedule } from "@/lib/helpers/types";

/*
 * useHabitReminders (task 8.6).
 *
 * Foreground-only nudges. For background delivery see the Inngest
 * push job — this hook only fires while the tab is open. We keep it
 * because:
 *   - iOS Safari pre-16.4 has no web push at all — for those users,
 *     foreground is the only channel.
 *   - On the happy path, foreground and background both fire at the
 *     same wall-clock instant. The server-side dedup is per
 *     `{habitId, dateKey}`; the client-side dedup is the Set below.
 *     Duplicate delivery is rare + harmless (the browser's tag-based
 *     coalescing handles it).
 *
 * Cadence: one wake-up per minute via setInterval(60_000). Cheap —
 * the body just iterates habits and compares HH:MM. Any heavier
 * gating (quiet hours, per-habit opt-out) is a constant-time check.
 *
 * Dedup: `firedRef` tracks `${habitId}:${dateKey}` keys. Reset once
 * per day via a new dateKey rollover (we simply let old keys
 * accumulate for 24h — tiny memory footprint).
 */

export interface NotificationGate {
  /** Respect the global on/off toggle. */
  enabled: boolean;
  /** "HH:MM" in user TZ, or null for "no quiet start". */
  quietHoursStart: string | null;
  /** "HH:MM" in user TZ, or null for "no quiet end". */
  quietHoursEnd: string | null;
  /** Habit ids the user has opted out of — skipped even if scheduled. */
  perHabitOptOut: readonly string[];
}

export interface UseHabitRemindersArgs {
  habits: readonly HabitDto[];
  timezone: string;
  gate: NotificationGate;
}

export function useHabitReminders({ habits, timezone, gate }: UseHabitRemindersArgs): void {
  const firedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) return;

    const tick = () => {
      if (!gate.enabled) return;
      if (Notification.permission !== "granted") return;
      const now = new Date();
      if (withinQuietHours(now, timezone, gate.quietHoursStart, gate.quietHoursEnd)) {
        return;
      }

      const nowKey = dateKeyFor(now, timezone);
      const currentHHMM = hhmmFor(now, timezone);

      for (const habit of habits) {
        if (habit.pausedAt) continue;
        if (gate.perHabitOptOut.includes(habit.id)) continue;
        const scheduled = scheduledTimeForToday(habit, now, timezone);
        if (!scheduled) continue;
        if (scheduled !== currentHHMM) continue;
        if (!isScheduledForDate(habitForScheduleShape(habit).frequency, now, timezone)) continue;

        const dedupKey = `${habit.id}:${nowKey}`;
        if (firedRef.current.has(dedupKey)) continue;
        firedRef.current.add(dedupKey);
        fireReminder(habit);
      }
    };

    // Fire an immediate tick on mount — misses a natural setInterval
    // boundary but catches habits whose scheduled time already passed
    // within this minute.
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [habits, timezone, gate]);
}

// ── Helpers ──────────────────────────────────────────────────────────

function habitForScheduleShape(habit: HabitDto): HabitForSchedule {
  return {
    scheduledTime: habit.scheduledTime,
    scheduledTimeByDay: (habit.scheduledTimeByDay as Record<string, string> | null) ?? null,
    frequency: habit.frequency,
  };
}

function scheduledTimeForToday(habit: HabitDto, now: Date, tz: string): string | null {
  // Per-day override beats the base scheduledTime. isoDayOfWeek
  // returns 1 (Mon) – 7 (Sun); schedule keys are ISO-1..7 per D6.
  const isoDow = isoDayOfWeek(now, tz);
  const override =
    habit.scheduledTimeByDay != null
      ? ((habit.scheduledTimeByDay as Record<string, string>)[String(isoDow)] ?? null)
      : null;
  return override ?? habit.scheduledTime;
}

function hhmmFor(date: Date, tz: string): string {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return fmt.format(date);
}

function isoDayOfWeek(date: Date, tz: string): number {
  // `weekday: "short"` isn't numeric in Intl — manually compute from
  // the TZ-normalized components.
  const dayName = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(date);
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

function withinQuietHours(
  now: Date,
  tz: string,
  start: string | null,
  end: string | null,
): boolean {
  if (!start || !end) return false;
  const nowMin = hhmmToMinutes(hhmmFor(now, tz));
  const startMin = hhmmToMinutes(start);
  const endMin = hhmmToMinutes(end);
  if (startMin === endMin) return false;
  // Over-midnight range (e.g. 22:00 → 07:00): quiet when now ≥ start
  // OR now < end. Single-day range: quiet when start ≤ now < end.
  if (startMin > endMin) {
    return nowMin >= startMin || nowMin < endMin;
  }
  return nowMin >= startMin && nowMin < endMin;
}

function hhmmToMinutes(hhmm: string): number {
  const match = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function fireReminder(habit: HabitDto): void {
  try {
    new Notification(habit.name, {
      body: habit.why || undefined,
      icon: "/icon-192.png",
      tag: `foreground-${habit.id}`,
    });
  } catch (err) {
    // Safari pre-PWA throws on new Notification even when permission
    // is granted. Silent-drop — the push path still covers them once
    // they've installed the PWA.
    console.warn("[reminders] fire failed", err);
  }
}
