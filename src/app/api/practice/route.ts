import { NextResponse } from "next/server";
import { buildEnvelope, requireAuthContext } from "@/lib/api/server";

/*
 * GET /api/practice — Phase 2 stub. Phase 9 will return routines, vitals,
 * current stack, bloodwork history, active protocol, and witness state.
 */
export async function GET() {
  const ctx = await requireAuthContext();
  if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  return NextResponse.json(buildEnvelope(ctx, {}));
}
