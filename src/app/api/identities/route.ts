import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { createIdentity } from "@/lib/db/identities";
import { identityRowDtoSchema } from "@/lib/schemas/api-identity";
import { createIdentitySchema } from "@/lib/schemas/identity";

/*
 * POST /api/identities (task 5.1)
 *
 * Create a new identity for the current user. Mirrors the POST /api/habits
 * shape: CSRF + auth gate, Zod parse, thin call through to the DB helper,
 * response re-validated against the wire schema as a drift catch.
 *
 * No rate limit yet — Phase 3.6 added Upstash-style limiting to mutations
 * but identity CRUD is bounded by human typing speed (a handful per user,
 * total). If abuse ever shows up, the pre-step wrapper is already here.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = createIdentitySchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const row = await createIdentity(auth.userId, input.data.name);
    const identity = identityRowDtoSchema.parse({ id: row.id, name: row.name });
    return NextResponse.json(buildEnvelope(auth, { identity }));
  } catch (err) {
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
