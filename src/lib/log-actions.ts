/*
 * Pure log-mutation logic.
 *
 * Two layers:
 *   1. `decide*Action` — the source of truth for what a mutation does
 *      (used by both the DB wrappers in src/lib/db/logs.ts and by the
 *      optimistic helpers below). Server-only callers can keep importing
 *      from `src/lib/db/logs.ts`, which re-exports these for back-compat.
 *
 *   2. `apply*Optimistic` — apply the same action to a client-side
 *      `LogDto[]` so the UI updates instantly before the server round-trip.
 *      The "id" on a freshly-created log is a placeholder; TanStack Query's
 *      `onSettled` invalidates the cache, which refetches and substitutes
 *      the real id. Until then, the placeholder is just enough to satisfy
 *      `logDtoSchema`.
 *
 * This module is client-safe — no Prisma, no `server-only` imports.
 */
import type { LogDto } from "./schemas/api-today";

export type ToggleAction = { kind: "delete" } | { kind: "complete" };
export type QuantityAction = { kind: "delete" } | { kind: "upsert"; quantity: number };

/**
 * Flip the completion state of a habit on the current day. Matches the
 * prototype's `toggleHabit` at disciplina.tsx:1095:
 *   - existing completed log → delete (returns to empty state)
 *   - existing skipped log → overwrite as completed (drops the reason)
 *   - no log → create as completed
 */
export function decideToggleAction(current: { completed: boolean } | null): ToggleAction {
  if (current?.completed) return { kind: "delete" };
  return { kind: "complete" };
}

/**
 * Map a quantity to an action. Quantity = 0 returns to empty state; any
 * positive quantity writes a log with `completed: true` (matching the
 * prototype at disciplina.tsx:1103) — the "met target" distinction is a
 * pure render concern at the HabitRow layer (quantity >= habit.target).
 *
 * We can't write `completed: false` for a partial-quantity log because the
 * DB CHECK `habit_log_skip_requires_reason` forbids it without a reason,
 * and a non-skip "partial" log shouldn't carry a friction reason.
 */
export function decideQuantityAction(quantity: number): QuantityAction {
  if (quantity === 0) return { kind: "delete" };
  return { kind: "upsert", quantity };
}

// ── Client-side optimistic helpers ────────────────────────────────────────

function placeholderId(habitId: string, dateKey: string): string {
  return `__optimistic_${habitId}_${dateKey}`;
}

function withoutLog(logs: readonly LogDto[], habitId: string, dateKey: string): LogDto[] {
  return logs.filter((l) => !(l.habitId === habitId && l.dateKey === dateKey));
}

function findLog(logs: readonly LogDto[], habitId: string, dateKey: string): LogDto | undefined {
  return logs.find((l) => l.habitId === habitId && l.dateKey === dateKey);
}

/** Append a fresh DTO; reuses an existing id when overwriting so the UI
 *  doesn't briefly see two logs for the same (habitId, dateKey). */
function upsertLog(logs: readonly LogDto[], next: LogDto): LogDto[] {
  const others = withoutLog(logs, next.habitId, next.dateKey);
  return [...others, next];
}

export function applyToggleOptimistic(
  logs: readonly LogDto[],
  habitId: string,
  dateKey: string,
  now: Date = new Date(),
): LogDto[] {
  const current = findLog(logs, habitId, dateKey);
  const action = decideToggleAction(current ? { completed: current.completed } : null);

  if (action.kind === "delete") {
    return withoutLog(logs, habitId, dateKey);
  }

  return upsertLog(logs, {
    id: current?.id ?? placeholderId(habitId, dateKey),
    habitId,
    dateKey,
    ts: now.toISOString(),
    completed: true,
    quantity: null,
    frictionReason: null,
  });
}

export function applySkipOptimistic(
  logs: readonly LogDto[],
  habitId: string,
  dateKey: string,
  reason: string,
  now: Date = new Date(),
): LogDto[] {
  const current = findLog(logs, habitId, dateKey);
  return upsertLog(logs, {
    id: current?.id ?? placeholderId(habitId, dateKey),
    habitId,
    dateKey,
    ts: now.toISOString(),
    completed: false,
    quantity: null,
    frictionReason: reason,
  });
}

export function applyQuantityOptimistic(
  logs: readonly LogDto[],
  habitId: string,
  dateKey: string,
  quantity: number,
  now: Date = new Date(),
): LogDto[] {
  const action = decideQuantityAction(quantity);
  if (action.kind === "delete") {
    return withoutLog(logs, habitId, dateKey);
  }
  const current = findLog(logs, habitId, dateKey);
  return upsertLog(logs, {
    id: current?.id ?? placeholderId(habitId, dateKey),
    habitId,
    dateKey,
    ts: now.toISOString(),
    completed: true,
    quantity: action.quantity,
    frictionReason: null,
  });
}
