import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { acceptInvite } from "@/lib/db/witness-invite";

/*
 * POST /api/witness/accept (task 11e.1)
 *
 * Body: { token }. The acceptance redeems the invite, creates the
 * mutual Witness pair, and returns ok/reason so the accept page can
 * show a tailored message (expired, already accepted, self-invite).
 */

const body = z.object({
  token: z.string().min(1).max(120),
});

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const parsed = body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "validation" }, { status: 400 });
  }

  const outcome = await acceptInvite(parsed.data.token, auth.userId);
  if (!outcome.ok) {
    // Map business outcomes to HTTP codes; the reason flows to the
    // client so the accept page shows specific copy.
    const status = outcome.reason === "not_found" ? 404 : 409;
    return NextResponse.json({ error: "accept_failed", reason: outcome.reason }, { status });
  }
  return NextResponse.json(buildEnvelope(auth, { ok: true }));
}
