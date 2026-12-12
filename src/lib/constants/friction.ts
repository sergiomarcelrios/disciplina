/*
 * Skip-reason options for the FrictionModal and HabitLog.frictionReason.
 *
 * The ordered list is also the display order in the modal. Ids are stable
 * database strings — never change one without a migration, or existing skip
 * logs will dangle.
 *
 * The `FrictionReasonId` union is used to narrow `skipHabitSchema` (see
 * src/lib/schemas/log.ts, wired in Phase 3.5) and by the label resolver at
 * display sites (e.g. the HabitRow "usual friction:" line).
 */

export const FRICTION_OPTIONS = [
  { id: "forgot", label: "Forgot" },
  { id: "no_time", label: "No time" },
  { id: "low_energy", label: "No energy" },
  { id: "resistance", label: "Didn't want to" },
] as const;

export type FrictionOption = (typeof FRICTION_OPTIONS)[number];
export type FrictionReasonId = FrictionOption["id"];

// Tuple-typed so Zod's `z.enum(...)` can consume it directly without a cast
// — keeps FRICTION_OPTIONS the single source of truth for the reason set.
export const FRICTION_REASON_IDS = FRICTION_OPTIONS.map((o) => o.id) as unknown as readonly [
  FrictionReasonId,
  ...FrictionReasonId[],
];

const LABEL_BY_ID: Record<string, string> = Object.fromEntries(
  FRICTION_OPTIONS.map((o) => [o.id, o.label]),
);

/**
 * Resolve a friction reason id to its display label. Returns null for
 * null/undefined input (e.g. completed logs) or for unknown ids (defensive
 * against future schema drift). Display sites typically lowercase the
 * label inline ("noted · forgot") — formatting belongs at the call site.
 */
export function frictionLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  return LABEL_BY_ID[id] ?? null;
}
