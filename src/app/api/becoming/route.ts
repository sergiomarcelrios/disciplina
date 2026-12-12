import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { getBecomingData } from "@/lib/api/becoming-data";

/*
 * GET /api/becoming (Phase 5 task 5.2)
 *
 * Returns the assembled "Becoming" payload: every identity (including
 * those with no habits — they render as empty groups), every habit, and
 * the last 30 days of logs for client-side consistency calculation.
 *
 * Auth gate via `requireAuthContext`; errors captured to Sentry. No CSRF
 * gate (read-only), no rate limit (read-only + tab-driven, not abusable).
 */
export async function GET() {
  const ctx = await requireAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  try {
    const data = await getBecomingData(ctx);
    return NextResponse.json(buildEnvelope(ctx, data));
  } catch (err) {
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
