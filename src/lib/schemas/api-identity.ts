import { z } from "zod";

/*
 * Wire contracts for /api/identities (Phase 5 task 5.1).
 *
 * `identityRowDtoSchema` represents a STANDALONE identity row — it
 * intentionally omits the `isPrimary` flag carried by `identityDtoSchema`
 * in `api-today.ts`, which only makes sense in habit-relative context
 * (the HabitIdentity join). Forcing a default of `isPrimary: false` on
 * every list call would lie to consumers about the join's semantics.
 *
 * `identityDeleteConflictSchema` mirrors the `IdentityDeleteConflict`
 * value returned from `deleteIdentity` — the route layer maps that value
 * to HTTP 409 with this body so the UI can surface the orphaned habit
 * names ("reassign these first") without re-fetching.
 */

export const identityRowDtoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
});

export const identityDeleteConflictSchema = z.object({
  error: z.literal("would_orphan"),
  habitNames: z.array(z.string()).min(1),
});

export type IdentityRowDto = z.infer<typeof identityRowDtoSchema>;
export type IdentityDeleteConflict = z.infer<typeof identityDeleteConflictSchema>;
