import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { getFocusPractice } from "@/lib/constants/focus";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";

/*
 * POST /api/focus-sessions (task 7.5)
 *
 * Logs a completed (or ended-early) focus practice. Body:
 *   { practiceId, startedAt, completedAt, durationSeconds, linkedHabitId? }
 *
 * Validation:
 *   - practiceId must match a known FOCUS_PRACTICES id (stable enum).
 *   - linkedHabitId, when provided, must belong to the authenticated
 *     user — otherwise the round-trip from HabitSessionModal's
 *     arrive-first button could cross-tenant link.
 *   - durationSeconds capped to 2h (7200s) to guard against a stuck
 *     runner that never emitted the completion POST.
 */

export const runtime = "nodejs";

const bodySchema = z.object({
  practiceId: z.string().min(1).max(64),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime(),
  durationSeconds: z.number().int().min(1).max(7200),
  linkedHabitId: z.string().min(1).max(64).optional(),
});

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = bodySchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  const practice = getFocusPractice(input.data.practiceId);
  if (!practice) {
    return NextResponse.json(
      { error: "unknown_practice", practiceId: input.data.practiceId },
      { status: 400 },
    );
  }

  // If the client passed a linkedHabitId, verify it belongs to this user
  // before we write it. Prisma's `where: { id, userId }` pattern would
  // also work during create via connectOrCreate, but a pre-write check
  // lets us 404 cleanly and not silently drop the link.
  if (input.data.linkedHabitId) {
    const habit = await prisma.habit.findFirst({
      where: { id: input.data.linkedHabitId, userId: auth.userId },
      select: { id: true },
    });
    if (!habit) {
      return NextResponse.json({ error: "habit_not_found" }, { status: 404 });
    }
  }

  const session = await prisma.focusSession.create({
    data: {
      userId: auth.userId,
      practiceId: input.data.practiceId,
      startedAt: new Date(input.data.startedAt),
      completedAt: new Date(input.data.completedAt),
      durationSeconds: input.data.durationSeconds,
      linkedHabitId: input.data.linkedHabitId ?? null,
    },
    select: {
      id: true,
      practiceId: true,
      startedAt: true,
      completedAt: true,
      durationSeconds: true,
      linkedHabitId: true,
    },
  });

  return NextResponse.json(
    buildEnvelope(auth, {
      session: {
        id: session.id,
        practiceId: session.practiceId,
        startedAt: session.startedAt.toISOString(),
        completedAt: session.completedAt.toISOString(),
        durationSeconds: session.durationSeconds,
        linkedHabitId: session.linkedHabitId,
      },
    }),
  );
}
