import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { getTodayData } from "@/lib/api/today-data";

/*
 * GET /api/today
 *
 * Returns the authenticated user's habits (all — paused included) plus
 * every HabitLog in the current ISO week. The client filters via
 * `shouldShowOnDate` and renders Today from the same shape the Becoming
 * tab (Phase 5) will consume.
 *
 * Auth: self-gated via `requireAuthContext` (middleware lets `/api/*` through).
 * Rate limit: not wired yet — Task 3.6 adds Upstash to all mutations, and
 * GETs like this one will be reviewed for rate-limiting in that pass.
 * Errors: caught and reported to Sentry; responses never leak stack traces.
 */
export async function GET() {
  const ctx = await requireAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  try {
    const data = await getTodayData(ctx);
    return NextResponse.json(buildEnvelope(ctx, data));
  } catch (err) {
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
