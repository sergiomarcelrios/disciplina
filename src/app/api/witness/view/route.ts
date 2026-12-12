import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { WITNESS_VIEW_FIELDS } from "@/lib/constants/witness";
import { getWitnessView } from "@/lib/db/witness";

/*
 * GET /api/witness/view — THE privacy boundary for witness data (9.7).
 *
 * Response shape MUST contain EXACTLY the four fields in
 * `WITNESS_VIEW_FIELDS` (identities, consistency7d, reviewedToday,
 * lastWeeklyReviewExists) or `null` when no witness is connected.
 * Nothing else. No habit names, no logs, no profile fields, no
 * bloodwork, no health data, no free-text notes.
 *
 * This is the same surface a real-human witness will read in P11e —
 * rehearsing it now for a mock witness gives us a working privacy
 * test suite that survives the transition.
 *
 * The response goes through `filterToViewFields` as a hard, auditable
 * second pass: even if a future refactor slips an extra field into
 * getWitnessView's return, this filter clips it. The privacy test
 * suite asserts both: (a) the shape from the DB layer is minimal,
 * and (b) the route response is ≤ the allow-list.
 */

export const runtime = "nodejs";

function filterToViewFields<T extends object>(
  raw: T,
): Record<(typeof WITNESS_VIEW_FIELDS)[number], unknown> {
  const out: Record<string, unknown> = {};
  for (const k of WITNESS_VIEW_FIELDS) {
    if (k in raw) out[k] = (raw as Record<string, unknown>)[k];
  }
  return out as Record<(typeof WITNESS_VIEW_FIELDS)[number], unknown>;
}

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const view = await getWitnessView(auth.userId);
  if (!view) return NextResponse.json(buildEnvelope(auth, { view: null }));
  return NextResponse.json(buildEnvelope(auth, { view: filterToViewFields(view) }));
}
