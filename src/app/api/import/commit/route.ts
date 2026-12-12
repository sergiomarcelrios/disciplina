/*
 * POST /api/import/commit — apply a prototype-state import.
 *
 * Runs the same plan the dry-run preview computed, then writes every
 * importable row in a single Prisma transaction. Merge-create semantics:
 * existing rows are not touched; new rows are appended. The UI warns
 * the user that import is best on a fresh account.
 *
 * Writes an AuditEvent { kind: 'data_import' } with the counts payload
 * so we can inspect what a given user's import actually touched later
 * without replaying the full state.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { applyImport } from "@/lib/db/import";
import { logAudit } from "@/lib/db/audit";
import { importStateSchema } from "@/lib/schemas/import";

export const runtime = "nodejs";

const bodySchema = z.object({
  state: importStateSchema,
});

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const result = await applyImport(auth.userId, parsed.data.state);
  await logAudit({
    userId: auth.userId,
    kind: "data_import",
    // Count totals only — no user content. Sentry redactEvent is the
    // belt; this is the braces.
    meta: {
      profile: result.counts.profile,
      identities: result.counts.identities,
      habits: result.counts.habits,
      logs: result.counts.logs,
      dailyReviews: result.counts.dailyReviews,
      weeklyReviews: result.counts.weeklyReviews,
      weeklyEssays: result.counts.weeklyEssays,
      skippedHabits: result.skipped.habits.length,
      skippedLogs: result.skipped.logs.length,
      skippedReviews: result.skipped.reviews.length,
    },
  });

  return NextResponse.json(
    buildEnvelope(auth, {
      counts: result.counts,
      skipped: result.skipped,
    }),
  );
}
