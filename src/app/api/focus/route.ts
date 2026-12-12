import { NextResponse } from "next/server";
import { buildEnvelope, requireAuthContext } from "@/lib/api/server";

/*
 * GET /api/focus — Phase 2 stub. Phase 7 will return practice library +
 * recent focus sessions.
 */
export async function GET() {
  const ctx = await requireAuthContext();
  if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  return NextResponse.json(buildEnvelope(ctx, {}));
}
