/*
 * POST /api/import/dry-run — preview a prototype-state import.
 *
 * Takes the raw state_v5 JSON blob (the shape the user downloads from
 * `/api/export`) and returns the plan: how many rows we'd write per
 * category, what we'd skip (with reasons), and which tail categories
 * we'd defer. No DB writes. Safe to call repeatedly.
 *
 * Purpose: let the user confirm the summary before pressing the
 * irreversible Commit button.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { computeImportPlan } from "@/lib/db/import";
import { importStateSchema } from "@/lib/schemas/import";

export const runtime = "nodejs";
// Larger imports can run long enough to hit default function timeouts
// on hot paths; commit is where that matters — dry-run is fast. Keep
// both routes on the same runtime for parity.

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

  const plan = computeImportPlan(parsed.data.state);
  return NextResponse.json(buildEnvelope(auth, { plan }));
}
