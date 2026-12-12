import "server-only";

import { Inngest } from "inngest";

import { env } from "@/lib/env";

/*
 * Inngest client (Phase 6 Session D). Background-jobs plane.
 *
 * `id` is the app identifier Inngest uses to sync functions in its
 * dashboard — "disciplina" is ours. The EVENT_KEY auth is picked up
 * automatically from INNGEST_EVENT_KEY in the environment; passing it
 * explicitly keeps the dependency on `env` visible + lintable.
 *
 * Functions are declared in `./functions.ts` and served via the Next
 * route handler at `src/app/api/inngest/route.ts`. Don't import this
 * module from client components — it carries the event key.
 */
export const inngest = new Inngest({
  id: "disciplina",
  eventKey: env.INNGEST_EVENT_KEY,
});

/**
 * Event names we publish. Keeping these as a single union makes every
 * callsite in `send()` discoverable by grep, and drives the function
 * trigger declarations in `./functions.ts`.
 */
export type DisciplinaEventName =
  | "photo.uploaded"
  | "habit.scheduled"
  | "habit.rescheduled"
  | "habit.canceled";

export interface PhotoUploadedEvent {
  name: "photo.uploaded";
  data: {
    userId: string;
    photoId: string;
    storageKey: string;
  };
}

/**
 * Habit reminder lifecycle (Phase 8).
 *
 *   habit.scheduled   — emit after a habit save when it has a
 *                        scheduledTime and is active. Payload carries
 *                        the exact UTC instant to fire + the habit id.
 *                        Kicks off the reminder function, which sleeps
 *                        until that time.
 *
 *   habit.rescheduled — emit on edit. The reminder function's
 *                        `cancelOn` config matches this event by
 *                        `data.habitId`, cancelling any in-flight run.
 *                        Callers typically follow immediately with a
 *                        fresh `habit.scheduled` for the new time.
 *
 *   habit.canceled    — emit on delete, pause, or notification opt-out.
 *                        Cancels any in-flight reminder run.
 */
export interface HabitScheduledEvent {
  name: "habit.scheduled";
  data: {
    userId: string;
    habitId: string;
    /** ISO 8601 UTC instant when the reminder should fire. */
    scheduledAt: string;
  };
}

export interface HabitRescheduledEvent {
  name: "habit.rescheduled";
  data: {
    habitId: string;
  };
}

export interface HabitCanceledEvent {
  name: "habit.canceled";
  data: {
    habitId: string;
  };
}
