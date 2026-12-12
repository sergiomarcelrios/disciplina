/*
 * Pure logic for log mutations — both server-side decisions and client-side
 * optimistic cache transforms. Lives outside `src/lib/db` so client code
 * (TanStack Query mutation hooks) can import without dragging Prisma into
 * the bundle.
 *
 * The decision helpers (`decide*Action`) are the source of truth for what
 * a mutation does; the optimistic helpers (`apply*Optimistic`) mirror the
 * same logic against a client-side `LogDto[]` so the UI updates instantly
 * before the network round-trip.
 */
import { describe, expect, it } from "vitest";
import {
  applyQuantityOptimistic,
  applySkipOptimistic,
  applyToggleOptimistic,
  decideQuantityAction,
  decideToggleAction,
} from "./log-actions";
import type { LogDto } from "./schemas/api-today";

describe("decideToggleAction (prototype parity — disciplina.tsx:1095)", () => {
  it("deletes an existing completed log", () => {
    expect(decideToggleAction({ completed: true })).toEqual({ kind: "delete" });
  });

  it("overwrites a skipped log as completed (drops the friction reason)", () => {
    expect(decideToggleAction({ completed: false })).toEqual({ kind: "complete" });
  });

  it("creates a completed log when none exists", () => {
    expect(decideToggleAction(null)).toEqual({ kind: "complete" });
  });
});

describe("decideQuantityAction", () => {
  it("quantity = 0 deletes the log (empty state)", () => {
    expect(decideQuantityAction(0)).toEqual({ kind: "delete" });
  });

  it("any positive quantity upserts (completion is a render concern)", () => {
    expect(decideQuantityAction(1)).toEqual({ kind: "upsert", quantity: 1 });
    expect(decideQuantityAction(20)).toEqual({ kind: "upsert", quantity: 20 });
  });
});

const mkLog = (overrides: Partial<LogDto> = {}): LogDto => ({
  id: "log_a",
  habitId: "h1",
  dateKey: "2026-04-17",
  ts: "2026-04-17T12:00:00.000Z",
  completed: true,
  quantity: null,
  frictionReason: null,
  ...overrides,
});

describe("applyToggleOptimistic", () => {
  const date = new Date("2026-04-17T15:00:00.000Z");

  it("creates a completed log when none exists for this (habit, dateKey)", () => {
    const result = applyToggleOptimistic([], "h1", "2026-04-17", date);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      habitId: "h1",
      dateKey: "2026-04-17",
      completed: true,
      quantity: null,
      frictionReason: null,
    });
    expect(result[0].ts).toBe(date.toISOString());
  });

  it("removes an existing completed log (returns to empty)", () => {
    const log = mkLog({ completed: true });
    const result = applyToggleOptimistic([log], "h1", "2026-04-17", date);
    expect(result).toEqual([]);
  });

  it("replaces a skipped log with a completed one (drops reason)", () => {
    const log = mkLog({ completed: false, frictionReason: "no_time" });
    const result = applyToggleOptimistic([log], "h1", "2026-04-17", date);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      habitId: "h1",
      dateKey: "2026-04-17",
      completed: true,
      frictionReason: null,
      quantity: null,
    });
  });

  it("preserves logs for OTHER habits", () => {
    const other = mkLog({ id: "log_b", habitId: "h2" });
    const result = applyToggleOptimistic([other], "h1", "2026-04-17", date);
    expect(result).toHaveLength(2);
    expect(result.find((l) => l.habitId === "h2")).toEqual(other);
  });

  it("preserves logs for SAME habit on a DIFFERENT dateKey", () => {
    const yesterday = mkLog({ id: "log_y", dateKey: "2026-04-16" });
    const result = applyToggleOptimistic([yesterday], "h1", "2026-04-17", date);
    expect(result).toHaveLength(2);
    expect(result.find((l) => l.dateKey === "2026-04-16")).toEqual(yesterday);
  });

  it("does not mutate the input array", () => {
    const logs = [mkLog({ completed: true })];
    const snapshot = JSON.parse(JSON.stringify(logs));
    applyToggleOptimistic(logs, "h1", "2026-04-17", date);
    expect(logs).toEqual(snapshot);
  });
});

describe("applySkipOptimistic", () => {
  const date = new Date("2026-04-17T15:00:00.000Z");

  it("creates a skipped log when none exists", () => {
    const result = applySkipOptimistic([], "h1", "2026-04-17", "forgot", date);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      habitId: "h1",
      dateKey: "2026-04-17",
      completed: false,
      frictionReason: "forgot",
      quantity: null,
    });
  });

  it("overwrites an existing completed log", () => {
    const log = mkLog({ completed: true });
    const result = applySkipOptimistic([log], "h1", "2026-04-17", "no_time", date);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      completed: false,
      frictionReason: "no_time",
      quantity: null,
    });
  });

  it("overwrites a skipped log with a different reason", () => {
    const log = mkLog({ completed: false, frictionReason: "forgot" });
    const result = applySkipOptimistic([log], "h1", "2026-04-17", "low_energy", date);
    expect(result[0].frictionReason).toBe("low_energy");
  });

  it("preserves other-habit logs", () => {
    const other = mkLog({ id: "log_b", habitId: "h2" });
    const result = applySkipOptimistic([other], "h1", "2026-04-17", "forgot", date);
    expect(result).toContainEqual(other);
  });
});

describe("applyQuantityOptimistic", () => {
  const date = new Date("2026-04-17T15:00:00.000Z");

  it("quantity = 0 removes an existing log", () => {
    const log = mkLog({ completed: true, quantity: 30 });
    const result = applyQuantityOptimistic([log], "h1", "2026-04-17", 0, date);
    expect(result).toEqual([]);
  });

  it("quantity = 0 is a no-op when no log exists", () => {
    const result = applyQuantityOptimistic([], "h1", "2026-04-17", 0, date);
    expect(result).toEqual([]);
  });

  it("creates a completed log with the given quantity (matches DB CHECK semantics)", () => {
    const result = applyQuantityOptimistic([], "h1", "2026-04-17", 30, date);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      habitId: "h1",
      dateKey: "2026-04-17",
      completed: true,
      quantity: 30,
      frictionReason: null,
    });
  });

  it("updates the quantity on an existing log", () => {
    const log = mkLog({ completed: true, quantity: 20 });
    const result = applyQuantityOptimistic([log], "h1", "2026-04-17", 45, date);
    expect(result).toHaveLength(1);
    expect(result[0].quantity).toBe(45);
  });

  it("clears a prior friction reason when setting quantity (the user is no longer skipping)", () => {
    const log = mkLog({ completed: false, frictionReason: "forgot" });
    const result = applyQuantityOptimistic([log], "h1", "2026-04-17", 30, date);
    expect(result[0].completed).toBe(true);
    expect(result[0].frictionReason).toBeNull();
  });
});
