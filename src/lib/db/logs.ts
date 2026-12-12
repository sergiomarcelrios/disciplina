/*
 * HabitLog mutations — toggle / skip / set-quantity.
 *
 * Decision logic lives in src/lib/log-actions.ts (client-safe, used by
 * both these server wrappers AND the optimistic-update mutation hooks).
 * This file just composes those decisions with Prisma calls.
 *
 * dateKey is always computed in the user's timezone via `dateKeyFor`. The
 * DB's CHECK constraint `habit_log_skip_requires_reason` enforces that a
 * `completed=false` log carries a `frictionReason`; every code path here
 * respects that (skips always set a reason; toggle/quantity clear the
 * reason when writing `completed=true`).
 */
import type { FrictionReasonId } from "@/lib/constants/friction";
import { dateKeyFor } from "@/lib/helpers/dates";
import {
  decideQuantityAction,
  decideToggleAction,
  type QuantityAction,
  type ToggleAction,
} from "@/lib/log-actions";
import { prisma } from "./prisma";

// Re-exports for callers that already imported from here.
export { decideQuantityAction, decideToggleAction, type QuantityAction, type ToggleAction };

/**
 * Verify a habit belongs to this user. Throws `'not_found'` otherwise —
 * route handlers map that to a 404 response. Lookup is cheap (PK) and
 * keeps each mutation endpoint race-safe when two tabs mutate the same row.
 */
async function loadOwnedHabit(userId: string, habitId: string) {
  const habit = await prisma.habit.findFirst({
    where: { id: habitId, userId },
    select: { id: true, target: true },
  });
  if (!habit) throw new Error("not_found");
  return habit;
}

export async function toggleHabitLog(
  userId: string,
  habitId: string,
  tz: string,
  now: Date = new Date(),
) {
  await loadOwnedHabit(userId, habitId);
  const dateKey = dateKeyFor(now, tz);

  const existing = await prisma.habitLog.findUnique({
    where: { habitId_dateKey: { habitId, dateKey } },
    select: { id: true, completed: true },
  });

  const action = decideToggleAction(existing);
  if (action.kind === "delete") {
    if (existing) await prisma.habitLog.delete({ where: { id: existing.id } });
    return null;
  }

  return prisma.habitLog.upsert({
    where: { habitId_dateKey: { habitId, dateKey } },
    create: {
      userId,
      habitId,
      dateKey,
      ts: now,
      completed: true,
      quantity: null,
      frictionReason: null,
    },
    update: { completed: true, quantity: null, frictionReason: null, ts: now },
  });
}

export async function skipHabitLog(
  userId: string,
  habitId: string,
  reason: FrictionReasonId,
  tz: string,
  now: Date = new Date(),
) {
  await loadOwnedHabit(userId, habitId);
  const dateKey = dateKeyFor(now, tz);

  return prisma.habitLog.upsert({
    where: { habitId_dateKey: { habitId, dateKey } },
    create: {
      userId,
      habitId,
      dateKey,
      ts: now,
      completed: false,
      quantity: null,
      frictionReason: reason,
    },
    update: { completed: false, frictionReason: reason, quantity: null, ts: now },
  });
}

export async function setHabitQuantity(
  userId: string,
  habitId: string,
  quantity: number,
  tz: string,
  now: Date = new Date(),
) {
  await loadOwnedHabit(userId, habitId);
  const dateKey = dateKeyFor(now, tz);
  const action = decideQuantityAction(quantity);

  if (action.kind === "delete") {
    const existing = await prisma.habitLog.findUnique({
      where: { habitId_dateKey: { habitId, dateKey } },
      select: { id: true },
    });
    if (existing) await prisma.habitLog.delete({ where: { id: existing.id } });
    return null;
  }

  return prisma.habitLog.upsert({
    where: { habitId_dateKey: { habitId, dateKey } },
    create: {
      userId,
      habitId,
      dateKey,
      ts: now,
      completed: true,
      quantity: action.quantity,
      frictionReason: null,
    },
    update: {
      completed: true,
      quantity: action.quantity,
      frictionReason: null,
      ts: now,
    },
  });
}
