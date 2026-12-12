import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";

/*
 * POST /api/user/timezone — update the authenticated user's IANA
 * timezone. Invoked by <TimezoneSync> on the (app) shell whenever the
 * browser's resolved timezone differs from the value we've stored.
 *
 * The browser zone is what every scheduled reminder time (HH:MM set
 * in EditHabitModal) resolves against in src/lib/push/scheduling.ts
 * via `fromZonedTime`. If the two ever drift — a new device, the user
 * traveled, onboarding left the fallback in place — reminders fire at
 * the wrong wall-clock time. This endpoint is the client's way to
 * reconcile silently.
 *
 * Validation is strict: Intl.DateTimeFormat throws for arbitrary
 * strings, and we reject there rather than writing garbage.
 */

const bodySchema = z.object({
  timezone: z.string().min(1).max(64),
});

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const timezone = parsed.data.timezone;
  try {
    // Constructing a formatter validates against the runtime's IANA
    // database — throws RangeError on unknown zone. Cheap ($0 ms).
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    return NextResponse.json({ error: "invalid_timezone" }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: auth.userId },
    data: { timezone },
  });

  return NextResponse.json({ ok: true });
}
