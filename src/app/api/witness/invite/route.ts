import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { createInvite, listActiveInvites, revokeInvite } from "@/lib/db/witness-invite";

/*
 * GET    /api/witness/invite — list current user's active (pending) invites.
 * POST   /api/witness/invite — generate a new single-use invite; returns
 *                              { invite, acceptUrl } where acceptUrl is a
 *                              path the inviter shares (not a full origin
 *                              — the client composes origin + path).
 * DELETE /api/witness/invite?id=<inviteId> — revoke a specific invite.
 */

const revokeQuery = z.object({ id: z.string().min(1) });

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const invites = await listActiveInvites(auth.userId);
  return NextResponse.json(buildEnvelope(auth, { invites }));
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const invite = await createInvite(auth.userId);
  return NextResponse.json(
    buildEnvelope(auth, {
      invite,
      acceptPath: `/witness/accept/${invite.token}`,
    }),
  );
}

export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const url = new URL(req.url);
  const parsed = revokeQuery.safeParse({ id: url.searchParams.get("id") });
  if (!parsed.success) {
    return NextResponse.json({ error: "validation" }, { status: 400 });
  }
  await revokeInvite(auth.userId, parsed.data.id);
  return NextResponse.json(buildEnvelope(auth, { ok: true }));
}
