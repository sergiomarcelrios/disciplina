import "server-only";

import { inngest } from "@/lib/inngest/client";
import { nextReminderAt, type HabitScheduleInputs } from "@/lib/push/scheduling";
import type { Frequency } from "@/lib/schemas/habit";

/*
 * Habit-reminder event emitters (Phase 8.7 + 8.8).
 *
 * Habit CRUD endpoints call one of these to keep the Inngest reminder
 * function in sync with the DB. Each returns once the event is
 * accepted by Inngest — we do NOT wait for the function run; the
 * function sleeps server-side until the scheduled instant.
 *
 * Naming reflects intent, not payload shape:
 *   - `emitHabitScheduled`   — after create / edit / resume
 *   - `emitHabitRescheduled` — before emitting a fresh schedule,
 *                              to cancel the previous in-flight run
 *   - `emitHabitCanceled`    — delete / pause / opt-out
 *
 * Fire-and-forget: the CRUD route shouldn't block on the event
 * acceptance. Inngest's client returns a promise — await to surface
 * transient errors in logs, but don't let them fail the CRUD call.
 */

export interface HabitScheduleContext {
  userId: string;
  habitId: string;
  timezone: string;
  schedule: HabitScheduleInputs;
}

/**
 * Emit `habit.scheduled` when a habit has a schedule + is active.
 * Computes the next fire time; if no fire is eligible within the
 * search window, emits nothing (the function would just no-op on
 * wake).
 */
export async function emitHabitScheduled(ctx: HabitScheduleContext): Promise<void> {
  const nextAt = nextReminderAt(ctx.schedule, ctx.timezone);
  if (!nextAt) return;
  try {
    await inngest.send({
      name: "habit.scheduled",
      data: {
        userId: ctx.userId,
        habitId: ctx.habitId,
        scheduledAt: nextAt.toISOString(),
      },
    });
  } catch (err) {
    console.warn("[habit-events] emitHabitScheduled failed", err);
  }
}

/**
 * Cancel any in-flight reminder run for the given habit. Fire before
 * `emitHabitScheduled` on edit paths so the new fire time replaces the
 * old one cleanly. Safe to call when no run is in flight — Inngest
 * simply has nothing to cancel.
 */
export async function emitHabitRescheduled(habitId: string): Promise<void> {
  try {
    await inngest.send({
      name: "habit.rescheduled",
      data: { habitId },
    });
  } catch (err) {
    console.warn("[habit-events] emitHabitRescheduled failed", err);
  }
}

/**
 * Cancel any in-flight reminder run. Called on delete + pause + opt-
 * out. Use this over `emitHabitRescheduled` when we're NOT re-emitting
 * a fresh schedule — the semantic difference is readable in logs.
 */
export async function emitHabitCanceled(habitId: string): Promise<void> {
  try {
    await inngest.send({
      name: "habit.canceled",
      data: { habitId },
    });
  } catch (err) {
    console.warn("[habit-events] emitHabitCanceled failed", err);
  }
}

/**
 * Compose HabitScheduleInputs from a Prisma Habit row — safe Json
 * narrowing + type alignment for `frequency` and `scheduledTimeByDay`.
 */
export function scheduleInputsFromHabit(habit: {
  scheduledTime: string | null;
  scheduledTimeByDay: unknown;
  frequency: unknown;
  pausedAt: Date | null;
}): HabitScheduleInputs {
  return {
    scheduledTime: habit.scheduledTime,
    scheduledTimeByDay: (habit.scheduledTimeByDay as Record<string, string> | null) ?? null,
    frequency: habit.frequency as Frequency,
    pausedAt: habit.pausedAt,
  };
}
