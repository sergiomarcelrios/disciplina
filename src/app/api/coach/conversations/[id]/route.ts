import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { coachConversationDetailSchema } from "@/lib/schemas/api-coach";

/*
 * GET    /api/coach/conversations/[id]  — full detail (metadata + all
 *                                         messages, ordered oldest → newest).
 *                                         Powers "reopen this conversation"
 *                                         in CoachModal.
 * DELETE /api/coach/conversations/[id]  — cascade-delete (Prisma schema's
 *                                         onDelete: Cascade drops messages).
 *
 * Both gated by ownership (`findFirst` scoped to userId — same
 * not_found-for-foreign pattern as the rest of the CRUD layer).
 */

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { id } = await params;
  const conversation = await prisma.coachConversation.findFirst({
    where: { id, userId: auth.userId },
    select: {
      id: true,
      title: true,
      summary: true,
      createdAt: true,
      lastMessageAt: true,
      focusHabit: { select: { id: true, name: true } },
      messages: {
        orderBy: { ts: "asc" },
        select: { id: true, role: true, content: true, ts: true },
      },
    },
  });
  if (!conversation) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const data = coachConversationDetailSchema.parse({
    id: conversation.id,
    title: conversation.title,
    summary: conversation.summary,
    focusHabit: conversation.focusHabit,
    createdAt: conversation.createdAt.toISOString(),
    lastMessageAt: conversation.lastMessageAt.toISOString(),
    messages: conversation.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      ts: m.ts.toISOString(),
    })),
  });

  return NextResponse.json(buildEnvelope(auth, { conversation: data }));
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
  const owned = await prisma.coachConversation.findFirst({
    where: { id, userId: auth.userId },
    select: { id: true },
  });
  if (!owned) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  // Cascade delete via schema's onDelete: Cascade on CoachMessage.
  await prisma.coachConversation.delete({ where: { id } });
  return NextResponse.json(buildEnvelope(auth, { deleted: true }));
}
