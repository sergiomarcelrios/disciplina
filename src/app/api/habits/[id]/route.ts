import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { toHabitDto } from "@/lib/api/today-data";
import { isSameOrigin } from "@/lib/csrf";
import { deleteHabit, updateHabit } from "@/lib/db/habits";
import {
  emitHabitCanceled,
  emitHabitRescheduled,
  emitHabitScheduled,
  scheduleInputsFromHabit,
} from "@/lib/push/habit-events";
import { habitDtoSchema } from "@/lib/schemas/api-today";
import { updateHabitSchema } from "@/lib/schemas/habit";

/*
 * PATCH /api/habits/[id]   — partial update.
 * DELETE /api/habits/[id]  — remove (cascade to HabitIdentity + HabitLog).
 *
 * Both gated by CSRF + auth. PATCH revalidates the merged shape against
 * the strict createHabitSchema (the partial update schema can't express
 * the cross-field quantitative-requires-unit+target invariant) — see
 * `updateHabit` in `src/lib/db/habits.ts` for the merge logic.
 */

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const input = updateHabitSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const row = await updateHabit(auth.userId, id, input.data);
    const habit = habitDtoSchema.parse(toHabitDto(row));

    // Push reminder lifecycle: cancel whatever's in flight, then emit
    // a fresh schedule. emitHabitScheduled no-ops when no schedule
    // applies (no scheduledTime, or habit just got paused via this
    // PATCH), so removing a scheduledTime cleanly kills the reminder.
    void (async () => {
      await emitHabitRescheduled(id);
      await emitHabitScheduled({
        userId: auth.userId,
        habitId: id,
        timezone: auth.timezone,
        schedule: scheduleInputsFromHabit(row),
      });
    })();

    return NextResponse.json(buildEnvelope(auth, { habit }));
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "not_found") {
        return NextResponse.json({ error: "not_found" }, { status: 404 });
      }
      if (err.message === "forbidden") {
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      }
      if (err.message === "validation") {
        return NextResponse.json(
          { error: "validation", details: { merged: ["invariant violated"] } },
          { status: 400 },
        );
      }
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { id } = await params;
  try {
    await deleteHabit(auth.userId, id);
    // Cancel any in-flight reminder so a deleted habit doesn't push.
    void emitHabitCanceled(id);
    return NextResponse.json(buildEnvelope(auth, { deleted: true }));
  } catch (err) {
    if (err instanceof Error && err.message === "not_found") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
