import "server-only";

import { prisma } from "@/lib/db/prisma";
import { dateKeyFor } from "@/lib/helpers/dates";
import { isScheduledForDate } from "@/lib/helpers/schedule";
import { afterFireBuffer, nextReminderAt, type HabitScheduleInputs } from "@/lib/push/scheduling";
import { sendPushToSubscriptions } from "@/lib/push/send";
import type { Frequency } from "@/lib/schemas/habit";

import { inngest } from "../client";

/*
 * Habit reminder scheduler (tasks 8.7 + 8.8).
 *
 * Flow:
 *   habit.scheduled { habitId, userId, scheduledAt }
 *     → step.sleepUntil(scheduledAt)
 *     → verify habit is still schedulable (not paused / still active
 *       / still scheduled for that day / not already logged today /
 *       user hasn't opted out / not in quiet hours)
 *     → fetch subscriptions, send push via web-push
 *     → prune dead subscriptions
 *     → re-emit habit.scheduled for the NEXT occurrence
 *
 * cancelOn matches habit.rescheduled + habit.canceled by habitId, so
 * any in-flight sleep is cancelled before the push fires when the
 * habit's scheduling changes.
 *
 * Idempotence:
 *   - `habit.scheduled` may be emitted multiple times for the same
 *     habit (edit + edit again). Each triggers a fresh function run;
 *     the PREVIOUS run cancels via cancelOn. In the narrow window
 *     between emit-new + cancel-old, both could briefly race; the
 *     notification `tag` (habit:<id>:<dateKey>) dedupes client-side.
 *   - Self-emitted `habit.scheduled` for the next occurrence runs
 *     through the same cancellation matchers — a user paging through
 *     edits between fires still gets a clean cancel.
 */

export const habitReminder = inngest.createFunction(
  {
    id: "habit-reminder",
    // Concurrency cap chosen to fit the Inngest free-plan per-function
    // ceiling (5). Per-habit ordering matters more than fan-out
    // throughput — a reminder's heavy step is `sleepUntil`, which
    // doesn't hold a concurrency slot while sleeping, so 5 concurrent
    // deliveries is ample for a single-user side project. Revisit when
    // user count passes ~dozens.
    concurrency: { limit: 5 },
    cancelOn: [
      { event: "habit.rescheduled", match: "data.habitId" },
      { event: "habit.canceled", match: "data.habitId" },
    ],
    triggers: [{ event: "habit.scheduled" }],
  },
  async ({ event, step, logger }) => {
    const { userId, habitId, scheduledAt } = event.data as {
      userId: string;
      habitId: string;
      scheduledAt: string;
    };

    // ── 1. Sleep until the scheduled instant ─────────────────────
    await step.sleepUntil("wait-for-reminder", new Date(scheduledAt));

    // ── 2. Verify + send in a single step (atomic unit of work) ─
    const deliverResult = await step.run("verify-and-send", async () => {
      const [habit, user, prefs, subscriptions] = await Promise.all([
        prisma.habit.findFirst({
          where: { id: habitId, userId },
          select: {
            id: true,
            name: true,
            why: true,
            scheduledTime: true,
            scheduledTimeByDay: true,
            frequency: true,
            pausedAt: true,
          },
        }),
        prisma.user.findUnique({
          where: { id: userId },
          select: { timezone: true },
        }),
        prisma.notificationPreferences.findUnique({
          where: { userId },
          select: {
            enabled: true,
            quietHoursStart: true,
            quietHoursEnd: true,
            perHabitOptOut: true,
          },
        }),
        prisma.pushSubscription.findMany({
          where: { userId },
          select: { id: true, endpoint: true, keys: true },
        }),
      ]);

      if (!habit || !user) {
        return { skipped: "habit_or_user_missing" as const };
      }
      if (habit.pausedAt) {
        return { skipped: "paused" as const };
      }
      // Global preferences default to enabled when the row doesn't
      // exist (fresh user who never touched settings). perHabitOptOut
      // defaults to empty.
      if (prefs && !prefs.enabled) {
        return { skipped: "prefs_disabled" as const };
      }
      if (prefs?.perHabitOptOut.includes(habitId)) {
        return { skipped: "per_habit_opt_out" as const };
      }
      const now = new Date();
      if (
        prefs &&
        withinQuietHours(now, user.timezone, prefs.quietHoursStart, prefs.quietHoursEnd)
      ) {
        return { skipped: "quiet_hours" as const };
      }
      if (!isScheduledForDate(habit.frequency as Frequency, now, user.timezone)) {
        return { skipped: "not_scheduled_today" as const };
      }
      // Don't push a habit the user has already logged today.
      const todayKey = dateKeyFor(now, user.timezone);
      const existingLog = await prisma.habitLog.findUnique({
        where: { habitId_dateKey: { habitId, dateKey: todayKey } },
        select: { completed: true },
      });
      if (existingLog?.completed) {
        return { skipped: "already_completed_today" as const };
      }
      if (subscriptions.length === 0) {
        return { skipped: "no_subscriptions" as const };
      }

      const result = await sendPushToSubscriptions(subscriptions, {
        title: habit.name,
        body: habit.why || undefined,
        tag: `habit:${habit.id}:${todayKey}`,
        habitId: habit.id,
        url: "/today",
      });

      // Prune dead endpoints per the send result's `removed` list.
      if (result.removed.length > 0) {
        await prisma.pushSubscription.deleteMany({
          where: { id: { in: result.removed } },
        });
      }

      return {
        skipped: null,
        sent: result.sent,
        removed: result.removed.length,
        errors: result.errors.length,
        inputs: {
          scheduledTime: habit.scheduledTime,
          scheduledTimeByDay: (habit.scheduledTimeByDay as Record<string, string> | null) ?? null,
          frequency: habit.frequency as Frequency,
          pausedAt: habit.pausedAt,
          timezone: user.timezone,
        } satisfies DeliverInputs,
      };
    });

    if (deliverResult.skipped) {
      logger.info(`[habit-reminder] ${habitId} skipped: ${deliverResult.skipped}`);
    } else {
      logger.info(
        `[habit-reminder] ${habitId} sent=${deliverResult.sent} removed=${deliverResult.removed} errors=${deliverResult.errors}`,
      );
    }

    // ── 3. Chain to the next occurrence ──────────────────────────
    // We re-emit `habit.scheduled` with the next fire time so a daily
    // reminder keeps firing day after day without a cron. cancelOn
    // continues to match on habit.rescheduled / canceled — editing
    // the habit during this sleep cancels the chain cleanly.
    //
    // Skip the re-emit on skipped-because-permanent reasons (paused,
    // missing) — the edit that caused it will emit a fresh event.
    if (deliverResult.skipped === "habit_or_user_missing")
      return { skipped: deliverResult.skipped };
    if (deliverResult.skipped === "paused") return { skipped: deliverResult.skipped };

    const inputs =
      "inputs" in deliverResult ? deliverResult.inputs : await loadInputs(userId, habitId);
    if (!inputs) return { skipped: "no_inputs" };
    const scheduleInputs: HabitScheduleInputs = {
      scheduledTime: inputs.scheduledTime,
      scheduledTimeByDay: inputs.scheduledTimeByDay,
      frequency: inputs.frequency,
      pausedAt: inputs.pausedAt,
    };
    const nextAt = nextReminderAt(scheduleInputs, inputs.timezone, afterFireBuffer(new Date()));
    if (!nextAt) return { skipped: "no_next" };
    await step.sendEvent("chain-next-reminder", {
      name: "habit.scheduled",
      data: { userId, habitId, scheduledAt: nextAt.toISOString() },
    });
    return { nextAt: nextAt.toISOString() };
  },
);

// ── Helpers ──────────────────────────────────────────────────────────

interface DeliverInputs {
  scheduledTime: string | null;
  scheduledTimeByDay: Record<string, string> | null;
  frequency: Frequency;
  pausedAt: Date | null;
  timezone: string;
}

async function loadInputs(userId: string, habitId: string): Promise<DeliverInputs | null> {
  const [habit, user] = await Promise.all([
    prisma.habit.findFirst({
      where: { id: habitId, userId },
      select: {
        scheduledTime: true,
        scheduledTimeByDay: true,
        frequency: true,
        pausedAt: true,
      },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } }),
  ]);
  if (!habit || !user) return null;
  return {
    scheduledTime: habit.scheduledTime,
    scheduledTimeByDay: (habit.scheduledTimeByDay as Record<string, string> | null) ?? null,
    frequency: habit.frequency as Frequency,
    pausedAt: habit.pausedAt,
    timezone: user.timezone,
  };
}

function withinQuietHours(
  now: Date,
  timezone: string,
  start: string | null,
  end: string | null,
): boolean {
  if (!start || !end) return false;
  const hhmm = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  const nowMin = hhmmToMinutes(hhmm);
  const startMin = hhmmToMinutes(start);
  const endMin = hhmmToMinutes(end);
  if (startMin === endMin) return false;
  if (startMin > endMin) return nowMin >= startMin || nowMin < endMin;
  return nowMin >= startMin && nowMin < endMin;
}

function hhmmToMinutes(hhmm: string): number {
  const match = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}
