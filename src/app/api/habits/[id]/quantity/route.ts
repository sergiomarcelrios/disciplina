import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { toLogDto } from "@/lib/api/today-data";
import { isSameOrigin } from "@/lib/csrf";
import { setHabitQuantity } from "@/lib/db";
import { logMutationResponseSchema } from "@/lib/schemas/api-log-mutation";
import { setQuantitySchema } from "@/lib/schemas/log";

/*
 * POST /api/habits/[id]/quantity
 *
 * Records a quantity for a quantitative habit. Zero deletes the log.
 * Completion is decided by `quantity >= habit.target`. Returns the new
 * log (or null when cleared) inside the D14 envelope.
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
  const input = setQuantitySchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const row = await setHabitQuantity(auth.userId, id, input.data.quantity, auth.timezone);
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
