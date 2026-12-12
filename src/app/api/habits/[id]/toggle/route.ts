import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { toLogDto } from "@/lib/api/today-data";
import { isSameOrigin } from "@/lib/csrf";
import { toggleHabitLog } from "@/lib/db";
import { logMutationResponseSchema } from "@/lib/schemas/api-log-mutation";

/*
 * POST /api/habits/[id]/toggle
 *
 * Flips the habit's completion state for today (prototype parity — see
 * src/lib/db/logs.ts). Empty body. Response carries the new log (or null
 * when the action cleared it) inside the D14 envelope.
 *
 * Auth: self-gated. Rate limit: wired in Task 3.6.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const row = await toggleHabitLog(auth.userId, id, auth.timezone);
    const data = logMutationResponseSchema.parse({
      log: row ? toLogDto(row) : null,
    });
    return NextResponse.json(buildEnvelope(auth, data));
  } catch (err) {
    if (err instanceof Error && err.message === "not_found") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
