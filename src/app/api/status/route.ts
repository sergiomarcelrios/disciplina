import { NextResponse } from "next/server";

import { prisma } from "@/lib/db/prisma";

/*
 * GET /api/status — uptime + health probe (task 12c.3).
 *
 * Public endpoint. No auth because the caller is UptimeRobot (or any
 * external monitor). The response is intentionally tiny — names the
 * build SHA so a red deploy can be distinguished from a cached client,
 * and reports DB-ping latency so "DB reachable but slow" surfaces as
 * an ok=true response with a high number rather than a silent pass.
 *
 * Response shape (on success):
 *   { ok: true, sha: "<short-sha>", dbLatencyMs: <number>, ts: <iso> }
 * On DB failure: HTTP 503 with { ok: false, error: "db_unreachable" }.
 * The 503 distinguishes "app up but can't serve traffic" from "app down"
 * (which would give the monitor a network error instead).
 *
 * Cache-control: no-store so intermediaries can't return a stale OK
 * while the app is actually down.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUILD_SHA = (process.env.VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 7) || "dev";

export async function GET() {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    return NextResponse.json(
      { ok: false, error: "db_unreachable", sha: BUILD_SHA, ts: new Date().toISOString() },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
  const dbLatencyMs = Date.now() - start;
  return NextResponse.json(
    {
      ok: true,
      sha: BUILD_SHA,
      dbLatencyMs,
      ts: new Date().toISOString(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
