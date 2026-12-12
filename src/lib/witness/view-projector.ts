/*
 * Real-user witness view projector (task 11e.3).
 *
 * Given the narrow slice of a user's state that a witness is allowed
 * to see, return the exact four privacy-safe fields. Pure function —
 * no Prisma, no I/O, no observability calls. The DB layer queries
 * ONLY these fields from Postgres; this module projects them.
 *
 * The ENTIRE privacy boundary is enforced by two invariants:
 *   1. The input shape below has only four concerns and no habit
 *      content, log text, profile fields, or health data. Adding a
 *      field here is a deliberate, reviewed diff.
 *   2. The return type is `WitnessView` which is `.strict()` on the
 *      consumer side — extra keys would fail downstream parsing.
 *
 * Any addition MUST also update:
 *   - src/lib/constants/witness.ts (WITNESS_VIEW_FIELDS allow-list)
 *   - src/lib/db/witness.test.ts (forbidden-substring scan)
 *   - docs/security/witness-threat-model.md
 */

import type { WitnessView } from "@/lib/db/witness";

export interface WitnessProjectionInput {
  /** Names of the user's identities. Ordered stably by createdAt. */
  identityNames: readonly string[];
  /**
   * Per-habit 7-day consistency percent (0-100). Averaged to produce
   * the overall `consistency7d` below. Empty array → 0.
   */
  habitConsistency7dPcts: readonly number[];
  /** True iff the user has a DailyReview row for today's dateKey. */
  reviewedToday: boolean;
  /** True iff the user has a WeeklyReview row for the current weekKey. */
  lastWeeklyReviewExists: boolean;
}

export function projectConnectedUserToView(input: WitnessProjectionInput): WitnessView {
  const consistency7d = averagePct(input.habitConsistency7dPcts);
  return {
    identities: [...input.identityNames],
    consistency7d,
    reviewedToday: input.reviewedToday,
    lastWeeklyReviewExists: input.lastWeeklyReviewExists,
  };
}

function averagePct(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sum = values.reduce((a, b) => a + clamp(b, 0, 100), 0);
  return Math.round(sum / values.length);
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(lo, Math.min(hi, v));
}
