import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { coachConversationSummarySchema } from "@/lib/schemas/api-coach";

/*
 * GET  /api/coach/conversations  — list the user's coach conversations
 *                                  (most-recently-active first).
 * POST /api/coach/conversations  — create a new empty conversation.
 *                                  Returns the new id so the client can
 *                                  pass it to /api/claude/coach.
 *
 * Note: the streaming /api/claude/coach route also auto-creates a
 * conversation when called without one. POST here is for the explicit
 * "Start new conversation" affordance that wants to mint an id BEFORE
 * the first message.
 */

const createBodySchema = z.object({
  habitId: z.string().min(1).optional(),
});

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const rows = await prisma.coachConversation.findMany({
    where: { userId: auth.userId },
    orderBy: { lastMessageAt: "desc" },
    select: {
      id: true,
      title: true,
      createdAt: true,
      lastMessageAt: true,
      focusHabit: { select: { id: true, name: true } },
    },
  });

  const conversations = rows.map((r) =>
    coachConversationSummarySchema.parse({
      id: r.id,
      title: r.title,
      focusHabit: r.focusHabit,
      createdAt: r.createdAt.toISOString(),
      lastMessageAt: r.lastMessageAt.toISOString(),
    }),
  );

  return NextResponse.json(buildEnvelope(auth, { conversations }));
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = createBodySchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  // If habitId is provided, verify ownership — otherwise a malicious
  // user could attach a coach conversation to someone else's habit.
  if (input.data.habitId) {
    const habit = await prisma.habit.findFirst({
      where: { id: input.data.habitId, userId: auth.userId },
      select: { id: true },
    });
    if (!habit) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }

  const now = new Date();
  const created = await prisma.coachConversation.create({
    data: {
      userId: auth.userId,
      focusHabitId: input.data.habitId ?? null,
      lastMessageAt: now,
    },
    select: {
      id: true,
      title: true,
      createdAt: true,
      lastMessageAt: true,
      focusHabit: { select: { id: true, name: true } },
    },
  });

  const conversation = coachConversationSummarySchema.parse({
    id: created.id,
    title: created.title,
    focusHabit: created.focusHabit,
    createdAt: created.createdAt.toISOString(),
    lastMessageAt: created.lastMessageAt.toISOString(),
  });

  return NextResponse.json(buildEnvelope(auth, { conversation }));
}
