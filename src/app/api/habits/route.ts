import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { toHabitDto } from "@/lib/api/today-data";
import { isSameOrigin } from "@/lib/csrf";
import { createHabit } from "@/lib/db/habits";
import { emitHabitScheduled, scheduleInputsFromHabit } from "@/lib/push/habit-events";
import { habitDtoSchema } from "@/lib/schemas/api-today";
import { createHabitSchema } from "@/lib/schemas/habit";

/*
 * POST /api/habits
 *
 * Create a new habit. Body validated by `createHabitSchema` (the same
 * schema EditHabitModal will compose against in 4.10) so server +
 * client agree on shape. Response carries the created habit (with
 * primary-first identities) inside the D14 envelope.
 *
 * Errors:
 *   - 400 validation — Zod rejection (includes the quantitative-
 *     requires-unit+target invariant).
 *   - 403 forbidden — origin mismatch OR an identityId in the request
 *     belongs to a different user.
 *   - 401 unauthenticated — no session.
 *   - 500 internal — Sentry-captured.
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
  const input = createHabitSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const row = await createHabit(auth.userId, input.data);
    const habit = habitDtoSchema.parse(toHabitDto(row));

    // Fire-and-forget: schedule a push reminder if the habit has a
    // scheduledTime. Inngest handles the sleep; we don't block the
    // create response on it.
    void emitHabitScheduled({
      userId: auth.userId,
      habitId: row.id,
      timezone: auth.timezone,
      schedule: scheduleInputsFromHabit(row),
    });

    return NextResponse.json(buildEnvelope(auth, { habit }));
  } catch (err) {
    if (err instanceof Error && err.message === "forbidden") {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
