import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { toLogDto } from "@/lib/api/today-data";
import { isSameOrigin } from "@/lib/csrf";
import { skipHabitLog } from "@/lib/db";
import { logMutationResponseSchema } from "@/lib/schemas/api-log-mutation";
import { skipHabitSchema } from "@/lib/schemas/log";

/*
 * POST /api/habits/[id]/skip
 *
 * Records a skip for today with a `FrictionReasonId` (narrowed via
 * `skipHabitSchema`). Upsert — overwrites any prior completion or skip
 * for today's dateKey. Returns the new log inside the D14 envelope.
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
  const body = await req.json().catch(() => ({}));
  const input = skipHabitSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const row = await skipHabitLog(auth.userId, id, input.data.reason, auth.timezone);
    const data = logMutationResponseSchema.parse({ log: toLogDto(row) });
    return NextResponse.json(buildEnvelope(auth, data));
  } catch (err) {
    if (err instanceof Error && err.message === "not_found") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
