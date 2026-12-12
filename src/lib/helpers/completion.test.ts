/*
 * `isHabitDone` is the single source of truth for "did the user complete
 * this habit on the given day?" It branches on habit type so stats helpers
 * (consistency, timesCompletedThisWeek) don't conflate a partial-quantity
 * log with a fully-completed one — a prototype bug this fix closes.
 */
import { describe, expect, it } from "vitest";
import { isHabitDone } from "./completion";

describe("isHabitDone — boolean habits", () => {
  const h = { type: "boolean" as const, target: null };

  it("true when the log is completed", () => {
    expect(isHabitDone(h, { completed: true, quantity: null })).toBe(true);
  });

  it("false when the log is a skip", () => {
    expect(isHabitDone(h, { completed: false, quantity: null })).toBe(false);
  });
});

describe("isHabitDone — quantitative habits (fixes prototype over-count bug)", () => {
  const h = { type: "quantitative" as const, target: 45 };

  it("true when quantity meets target", () => {
    expect(isHabitDone(h, { completed: true, quantity: 45 })).toBe(true);
  });

  it("true when quantity exceeds target", () => {
    expect(isHabitDone(h, { completed: true, quantity: 60 })).toBe(true);
  });

  it("false when quantity is below target (log.completed is ignored)", () => {
    // Key case. DB writes `completed: true` for any positive quantity (the
    // CHECK constraint can't distinguish partial vs full). Without this
    // helper, consistency counted partials as done. This test locks the fix.
    expect(isHabitDone(h, { completed: true, quantity: 20 })).toBe(false);
  });

  it("false when quantity is null (boolean-style log on a quant habit)", () => {
    expect(isHabitDone(h, { completed: true, quantity: null })).toBe(false);
  });

  it("false when target is null (habit author misconfiguration)", () => {
    expect(
      isHabitDone({ type: "quantitative", target: null }, { completed: true, quantity: 10 }),
    ).toBe(false);
  });
});
