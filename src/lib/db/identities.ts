/*
 * Identity CRUD helpers (task 5.1). Mirrors src/lib/db/habits.ts shape.
 *
 * Delete semantics:
 *   - Refuses to delete an identity that is the SOLE identity on any
 *     habit — orphaning a habit (zero identities) violates the schema's
 *     min(1) invariant on createHabitSchema and would surface as a
 *     habit that vanishes from TodayView's bucket loop. Routes map
 *     this to HTTP 409 "conflict" with the list of orphaned habit
 *     names so the UI can prompt the user to reassign first.
 *   - HabitIdentity rows for non-sole occurrences cascade-delete via
 *     the schema's onDelete: Cascade, so habits keep their other
 *     identities cleanly.
 */
import { prisma } from "./prisma";

async function loadOwnedIdentity(userId: string, identityId: string) {
  const identity = await prisma.identity.findFirst({
    where: { id: identityId, userId },
  });
  if (!identity) throw new Error("not_found");
  return identity;
}

export async function createIdentity(userId: string, name: string) {
  return prisma.identity.create({
    data: { userId, name },
  });
}

export async function updateIdentity(userId: string, identityId: string, patch: { name?: string }) {
  await loadOwnedIdentity(userId, identityId);
  return prisma.identity.update({
    where: { id: identityId },
    data: { ...(patch.name !== undefined ? { name: patch.name } : {}) },
  });
}

export interface IdentityDeleteConflict {
  kind: "would_orphan";
  /** Names of habits that would lose their only identity. */
  habitNames: string[];
}

export async function deleteIdentity(
  userId: string,
  identityId: string,
): Promise<{ ok: true } | IdentityDeleteConflict> {
  await loadOwnedIdentity(userId, identityId);

  // Look for habits that have this identity as their ONLY identity.
  // The COUNT could be done in pure SQL via a subquery for efficiency,
  // but at <50 habits per user the JS-side check is fine.
  const habits = await prisma.habit.findMany({
    where: {
      userId,
      identities: { some: { identityId } },
    },
    select: {
      name: true,
      identities: { select: { identityId: true } },
    },
  });
  const wouldOrphan = habits.filter(
    (h) => h.identities.length === 1 && h.identities[0]?.identityId === identityId,
  );
  if (wouldOrphan.length > 0) {
    return { kind: "would_orphan", habitNames: wouldOrphan.map((h) => h.name) };
  }

  await prisma.identity.delete({ where: { id: identityId } });
  return { ok: true };
}
