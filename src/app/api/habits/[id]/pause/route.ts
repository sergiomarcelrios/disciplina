import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { toHabitDto } from "@/lib/api/today-data";
import { isSameOrigin } from "@/lib/csrf";
import { pauseHabit } from "@/lib/db/habits";
import { emitHabitCanceled } from "@/lib/push/habit-events";
import { habitDtoSchema } from "@/lib/schemas/api-today";

/*
 * POST /api/habits/[id]/pause
 *
 * Sets `pausedAt = now`. Empty body. Idempotent — re-pausing an already-
 * paused habit just refreshes the timestamp (downstream consistency
 * stats use `pausedAt` as a denominator gate, not as a transition log).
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
    const row = await pauseHabit(auth.userId, id);
    // Re-load with identities for a consistent envelope shape.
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
    // Cancel any in-flight reminder — paused habits don't push.
    void emitHabitCanceled(id);
    return NextResponse.json(buildEnvelope(auth, { habit }));
  } catch (err) {
    if (err instanceof Error && err.message === "not_found") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
