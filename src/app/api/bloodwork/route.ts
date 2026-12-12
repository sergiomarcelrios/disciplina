import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { createBloodwork, listBloodwork } from "@/lib/db/bloodwork";
import { isSameOrigin } from "@/lib/csrf";
import { createBloodworkSchema } from "@/lib/schemas/bloodwork";

/*
 * GET  /api/bloodwork — returns all entries for the user, newest first.
 * POST /api/bloodwork — append-only create. Each draw is a fresh row per
 * D11 — no overwrite, no merge. History is the point.
 */

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const entries = await listBloodwork(auth.userId);
  return NextResponse.json(buildEnvelope(auth, { entries }));
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const parsed = createBloodworkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const entry = await createBloodwork(auth.userId, parsed.data);
  return NextResponse.json(buildEnvelope(auth, { entry }));
}
