import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { deleteRoutine, getRoutine } from "@/lib/db/routine";
import { routineTypeSchema } from "@/lib/schemas/routine";

/*
 * GET    /api/routines/[type] — a single morning or evening routine.
 * DELETE /api/routines/[type] — clear that routine.
 */

export async function GET(_req: Request, { params }: { params: Promise<{ type: string }> }) {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const { type: rawType } = await params;
  const parsed = routineTypeSchema.safeParse(rawType);
  if (!parsed.success) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const routine = await getRoutine(auth.userId, parsed.data);
  return NextResponse.json(buildEnvelope(auth, { routine }));
}

export async function DELETE(req: Request, { params }: { params: Promise<{ type: string }> }) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const { type: rawType } = await params;
  const parsed = routineTypeSchema.safeParse(rawType);
  if (!parsed.success) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  await deleteRoutine(auth.userId, parsed.data);
  return NextResponse.json(buildEnvelope(auth, { ok: true }));
}
