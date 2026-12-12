import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { listNudges, sendNudge } from "@/lib/db/witness";

/*
 * GET  /api/witness/nudge — list recent nudges (most recent first).
 * POST /api/witness/nudge — send a nudge "to_them"; mock preset
 *                            responds with a random voicePool line.
 */

const sendBody = z.object({
  text: z.string().min(1).max(280),
});

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const nudges = await listNudges(auth.userId);
  return NextResponse.json(buildEnvelope(auth, { nudges }));
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const parsed = sendBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const nudges = await sendNudge(auth.userId, parsed.data.text);
    return NextResponse.json(buildEnvelope(auth, { nudges }));
  } catch (err) {
    if (err instanceof Error && err.message === "not_found") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    throw err;
  }
}
