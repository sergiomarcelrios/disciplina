/*
 * Habit CRUD helpers (task 4.8). Mirrors src/lib/db/logs.ts shape:
 * thin Prisma wrappers, ownership checks throw `'not_found'` /
 * `'forbidden'` for routes to map to 404 / 403, identity-set diffs
 * happen inside transactions so partial writes never leave the
 * HabitIdentity join in an inconsistent state.
 *
 * Key invariants enforced here (above and beyond the Zod schemas):
 *   1. Every identityId on a create or update must belong to the same
 *      user — otherwise a user could attach their habit to someone
 *      else's identity.
 *   2. HabitIdentity rows are wholesale-replaced on identity changes,
 *      not diffed — at most 10 identities per habit (per the schema's
 *      `.max(10)`), the perf delta vs diff-and-patch is invisible and
 *      the simpler code path eliminates the off-by-one risk that
 *      diff logic invites.
 *   3. The primary identity is always the first item in the input
 *      `identityIds` array (or explicitly the one matching
 *      `primaryIdentityId` when provided). Defaulting to first keeps
 *      the create path ergonomic.
 *   4. Update paths re-validate the quantitative-requires-unit+target
 *      invariant against the merged shape (existing + patch), since
 *      the partial update schema can't express cross-field rules.
 */
import { Prisma } from "@/generated/prisma/client";
import {
  createHabitSchema,
  type CreateHabitInput,
  type UpdateHabitInput,
} from "@/lib/schemas/habit";
import { prisma } from "./prisma";

// ── Ownership + lookup helpers ──────────────────────────────────────────

/**
 * Throw `'not_found'` if the habit doesn't exist OR doesn't belong to
 * `userId`. Returning the same error in both cases prevents
 * enumeration of other users' habit IDs.
 */
async function loadOwnedHabit(userId: string, habitId: string) {
  const habit = await prisma.habit.findFirst({
    where: { id: habitId, userId },
  });
  if (!habit) throw new Error("not_found");
  return habit;
}

/**
 * Verify every identityId in the input list belongs to `userId`.
 * Throws `'forbidden'` on any foreign id; the route handler maps to 403.
 * Single query — no per-id round-trip.
 */
async function assertOwnsAllIdentities(
  tx: Prisma.TransactionClient,
  userId: string,
  identityIds: readonly string[],
): Promise<void> {
  const owned = await tx.identity.findMany({
    where: { id: { in: [...identityIds] }, userId },
    select: { id: true },
  });
  if (owned.length !== identityIds.length) {
    throw new Error("forbidden");
  }
}

// ── Create ──────────────────────────────────────────────────────────────

export async function createHabit(userId: string, input: CreateHabitInput) {
  const primaryId = input.identityIds[0];

  return prisma.$transaction(async (tx) => {
    await assertOwnsAllIdentities(tx, userId, input.identityIds);

    return tx.habit.create({
      data: {
        userId,
        name: input.name,
        type: input.type,
        unit: input.unit,
        target: input.target,
        frequency: input.frequency,
        why: input.why ?? "",
        howToStart: input.howToStart ?? "",
        keepGoing: input.keepGoing ?? "",
        durationMinutes: input.durationMinutes ?? null,
        scheduledTime: input.scheduledTime ?? null,
        // Prisma's nullable JSON columns require `Prisma.JsonNull`
        // (not plain null) to write a SQL NULL — distinguishes from
        // `Prisma.DbNull` (write JSON `null` literal).
        scheduledTimeByDay: input.scheduledTimeByDay ?? Prisma.JsonNull,
        identities: {
          create: input.identityIds.map((identityId) => ({
            identityId,
            isPrimary: identityId === primaryId,
          })),
        },
      },
      include: {
        identities: {
          include: { identity: true },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        },
      },
    });
  });
}

// ── Update ──────────────────────────────────────────────────────────────

/**
 * Apply a partial update. Verifies the merged shape (existing + patch)
 * still satisfies the quantitative-requires-unit+target invariant —
 * the partial schema can't express cross-field constraints, so we
 * re-validate against `createHabitSchema` here. Throws `'validation'`
 * on a bad merged state; route maps to 400.
 *
 * If `identityIds` is provided, replaces all HabitIdentity rows in a
 * single transaction (delete-all-then-recreate, see file header).
 */
export async function updateHabit(userId: string, habitId: string, patch: UpdateHabitInput) {
  const existing = await loadOwnedHabit(userId, habitId);

  // Merge existing + patch and revalidate against the strict create
  // schema. This catches "set type=quantitative without setting unit"
  // and similar cross-field issues that .partial() can't express.
  const merged = {
    name: patch.name ?? existing.name,
    type: patch.type ?? existing.type,
    unit: patch.unit !== undefined ? patch.unit : existing.unit,
    target: patch.target !== undefined ? patch.target : existing.target,
    frequency: patch.frequency ?? (existing.frequency as unknown as CreateHabitInput["frequency"]),
    why: patch.why ?? existing.why,
    howToStart: patch.howToStart ?? existing.howToStart,
    keepGoing: patch.keepGoing ?? existing.keepGoing,
    durationMinutes:
      patch.durationMinutes !== undefined ? patch.durationMinutes : existing.durationMinutes,
    scheduledTime: patch.scheduledTime !== undefined ? patch.scheduledTime : existing.scheduledTime,
    scheduledTimeByDay:
      patch.scheduledTimeByDay !== undefined
        ? patch.scheduledTimeByDay
        : (existing.scheduledTimeByDay as Record<string, string> | null),
    // identityIds isn't on the existing row directly — we only need
    // it for validation if patch.identityIds is provided.
    identityIds: patch.identityIds ?? ["__placeholder__"],
  } satisfies CreateHabitInput;
  const reparsed = createHabitSchema.safeParse(merged);
  if (!reparsed.success) throw new Error("validation");

  return prisma.$transaction(async (tx) => {
    if (patch.identityIds) {
      await assertOwnsAllIdentities(tx, userId, patch.identityIds);
    }

    // Build the data object only with fields the patch actually included
    // — undefined would otherwise overwrite a column with null.
    const data: Prisma.HabitUpdateInput = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.type !== undefined) data.type = patch.type;
    if (patch.unit !== undefined) data.unit = patch.unit;
    if (patch.target !== undefined) data.target = patch.target;
    if (patch.frequency !== undefined) {
      data.frequency = patch.frequency as unknown as Prisma.InputJsonValue;
    }
    if (patch.why !== undefined) data.why = patch.why;
    if (patch.howToStart !== undefined) data.howToStart = patch.howToStart;
    if (patch.keepGoing !== undefined) data.keepGoing = patch.keepGoing;
    if (patch.durationMinutes !== undefined) data.durationMinutes = patch.durationMinutes;
    if (patch.scheduledTime !== undefined) data.scheduledTime = patch.scheduledTime;
    if (patch.scheduledTimeByDay !== undefined) {
      data.scheduledTimeByDay = patch.scheduledTimeByDay ?? Prisma.JsonNull;
    }

    await tx.habit.update({ where: { id: habitId }, data });

    if (patch.identityIds) {
      const primaryId = patch.identityIds[0];
      await tx.habitIdentity.deleteMany({ where: { habitId } });
      await tx.habitIdentity.createMany({
        data: patch.identityIds.map((identityId) => ({
          habitId,
          identityId,
          isPrimary: identityId === primaryId,
        })),
      });
    }

    return tx.habit.findUniqueOrThrow({
      where: { id: habitId },
      include: {
        identities: {
          include: { identity: true },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        },
      },
    });
  });
}

// ── Delete / pause / resume ─────────────────────────────────────────────

export async function deleteHabit(userId: string, habitId: string): Promise<void> {
  await loadOwnedHabit(userId, habitId);
  // Cascade rules in schema.prisma drop HabitIdentity + HabitLog rows.
  await prisma.habit.delete({ where: { id: habitId } });
}

export async function pauseHabit(userId: string, habitId: string, now: Date = new Date()) {
  await loadOwnedHabit(userId, habitId);
  return prisma.habit.update({
    where: { id: habitId },
    data: { pausedAt: now },
  });
}

export async function resumeHabit(userId: string, habitId: string) {
  await loadOwnedHabit(userId, habitId);
  return prisma.habit.update({
    where: { id: habitId },
    data: { pausedAt: null },
  });
}
