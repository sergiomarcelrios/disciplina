import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { deleteIdentity, updateIdentity } from "@/lib/db/identities";
import { identityRowDtoSchema } from "@/lib/schemas/api-identity";
import { updateIdentitySchema } from "@/lib/schemas/identity";

/*
 * PATCH /api/identities/[id]   — rename an identity.
 * DELETE /api/identities/[id]  — remove (refuses to orphan habits).
 *
 * Both gated by CSRF + auth.
 *
 * The DELETE conflict path returns 409 with `{ error: "would_orphan",
 * habitNames: [...] }` so the UI can prompt the user to reassign those
 * habits to a different identity first. 409 (not 400) per RFC 7231: the
 * request is well-formed, the conflict is with the *current state* of
 * the resource, and the client can resolve it (by reassigning).
 */

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const input = updateIdentitySchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const row = await updateIdentity(auth.userId, id, input.data);
    const identity = identityRowDtoSchema.parse({ id: row.id, name: row.name });
    return NextResponse.json(buildEnvelope(auth, { identity }));
  } catch (err) {
    if (err instanceof Error && err.message === "not_found") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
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
  try {
    const result = await deleteIdentity(auth.userId, id);
    if ("kind" in result) {
      // Orphan-prevention conflict — return 409 with the list so the UI
      // can show "reassign these first: <names>".
      return NextResponse.json(
        { error: "would_orphan", habitNames: result.habitNames },
        { status: 409 },
      );
    }
    return NextResponse.json(buildEnvelope(auth, { deleted: true }));
  } catch (err) {
    if (err instanceof Error && err.message === "not_found") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
