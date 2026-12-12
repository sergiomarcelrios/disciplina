import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { toHabitDto } from "@/lib/api/today-data";
import { isSameOrigin } from "@/lib/csrf";
import { resumeHabit } from "@/lib/db/habits";
import { emitHabitScheduled, scheduleInputsFromHabit } from "@/lib/push/habit-events";
import { habitDtoSchema } from "@/lib/schemas/api-today";

/*
 * POST /api/habits/[id]/resume
 *
 * Clears `pausedAt`. Empty body. Idempotent — resuming an already-
 * active habit is a no-op write (sets pausedAt: null when it's already
 * null), kept simple to avoid a pre-check round-trip.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { id } = await params;
  try {
    const row = await resumeHabit(auth.userId, id);
    const { prisma } = await import("@/lib/db/prisma");
    const full = await prisma.habit.findUniqueOrThrow({
      where: { id: row.id },
      include: {
        identities: {
          include: { identity: true },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        },
      },
    });
    const habit = habitDtoSchema.parse(toHabitDto(full));
    // Re-arm the reminder pipeline now that the habit is active again.
    void emitHabitScheduled({
      userId: auth.userId,
      habitId: id,
      timezone: auth.timezone,
      schedule: scheduleInputsFromHabit(full),
    });
    return NextResponse.json(buildEnvelope(auth, { habit }));
  } catch (err) {
    if (err instanceof Error && err.message === "not_found") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
