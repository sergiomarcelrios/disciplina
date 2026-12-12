import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { listRoutines, upsertRoutine } from "@/lib/db/routine";
import { createRoutineSchema } from "@/lib/schemas/routine";

/*
 * GET  /api/routines — list morning + evening (0-2 rows).
 * POST /api/routines — upsert by (userId, type).
 */

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const routines = await listRoutines(auth.userId);
  return NextResponse.json(buildEnvelope(auth, { routines }));
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const parsed = createRoutineSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const routine = await upsertRoutine(auth.userId, parsed.data);
  return NextResponse.json(buildEnvelope(auth, { routine }));
}
