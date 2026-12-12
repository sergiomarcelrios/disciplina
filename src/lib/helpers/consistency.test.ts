/*
 * Tests for src/lib/helpers/consistency.ts.
 *
 * Both helpers walk `days` past days back from `refDate` in the user's TZ.
 * Paused days and non-scheduled days are excluded from the denominator.
 */
import { describe, expect, it } from "vitest";
import { consistency, frictionSummary } from "./consistency";
import type { Frequency } from "@/lib/schemas/habit";
import type { HabitForStats, LogForStats, LogLookup } from "./types";

function lookupFrom(map: Record<string, Partial<LogForStats>>): LogLookup {
  return (habitId, dateKey) => {
    const l = map[`${habitId}_${dateKey}`];
    if (!l) return undefined;
    return {
      completed: !!l.completed,
      quantity: l.quantity ?? null,
      frictionReason: l.frictionReason ?? null,
    };
  };
}

const habit = (id: string, frequency: Frequency, pausedAt: Date | null = null): HabitForStats => ({
  id,
  type: "boolean",
  target: null,
  frequency,
  pausedAt,
});

describe("consistency — calendar-frequency habits", () => {
  // 14-day window ending 2026-04-17 (Fri). For "daily", all 14 days count.
  const friday = new Date("2026-04-17T12:00:00Z");

  it("reports 100% when every scheduled day in the window is completed", () => {
    const completed: Record<string, Partial<LogForStats>> = {};
    for (let i = 0; i < 7; i++) {
      const d = new Date(friday);
      d.setUTCDate(d.getUTCDate() - i);
      const dk = d.toISOString().slice(0, 10);
      completed[`h1_${dk}`] = { completed: true };
    }
    const result = consistency(
      habit("h1", { type: "daily" }),
      lookupFrom(completed),
      7,
      "UTC",
      friday,
    );
    expect(result).toEqual({ pct: 100, done: 7, logged: 7, total: 7 });
  });

  it("rounds partial completion to the nearest integer", () => {
    // 5 of 7 daily days completed → 71.4% → 71
    const completed = lookupFrom({
      "h1_2026-04-11": { completed: true },
      "h1_2026-04-12": { completed: true },
      "h1_2026-04-13": { completed: true },
      "h1_2026-04-15": { completed: true },
      "h1_2026-04-17": { completed: true },
    });
    const result = consistency(habit("h1", { type: "daily" }), completed, 7, "UTC", friday);
    expect(result).toEqual({ pct: 71, done: 5, logged: 7, total: 7 });
  });

  it("weekdays: non-scheduled days drop out of the denominator", () => {
    // 7-day window: Sat 11, Sun 12, Mon 13, Tue 14, Wed 15, Thu 16, Fri 17.
    // Scheduled (weekdays) = 13/14/15/16/17 = 5 days. Completed: 13, 15 → 2/5 = 40%.
    const lookup = lookupFrom({
      "h1_2026-04-13": { completed: true },
      "h1_2026-04-15": { completed: true },
    });
    const result = consistency(habit("h1", { type: "weekdays" }), lookup, 7, "UTC", friday);
    expect(result).toEqual({ pct: 40, done: 2, logged: 5, total: 7 });
  });

  it("excludes days on or after pausedAt from the denominator", () => {
    // Pause at 2026-04-15T00:00Z: days 15, 16, 17 are paused.
    // Scheduled-and-unpaused weekdays in window: 13, 14 = 2. Completed: 13 → 1/2 = 50%.
    const lookup = lookupFrom({ "h1_2026-04-13": { completed: true } });
    const result = consistency(
      habit("h1", { type: "weekdays" }, new Date("2026-04-15T00:00:00Z")),
      lookup,
      7,
      "UTC",
      friday,
    );
    expect(result).toEqual({ pct: 50, done: 1, logged: 2, total: 7 });
  });

  it("returns pct=0 cleanly when no days in the window are eligible", () => {
    // weekdays habit, 2-day window ending Sunday → [Sat 18, Sun 19]. 0 scheduled.
    const sunday = new Date("2026-04-19T12:00:00Z");
    const result = consistency(
      habit("h1", { type: "weekdays" }),
      () => undefined,
      2,
      "UTC",
      sunday,
    );
    expect(result).toEqual({ pct: 0, done: 0, logged: 0, total: 2 });
  });
});

describe("consistency — times_per_week", () => {
  const friday = new Date("2026-04-17T12:00:00Z");

  it("scales expected completions by active days (not calendar days)", () => {
    // 7-day window, target 3/week, 3 completions → 3 / (7 * 3/7) = 1.0 → 100%.
    const lookup = lookupFrom({
      "h1_2026-04-13": { completed: true },
      "h1_2026-04-15": { completed: true },
      "h1_2026-04-17": { completed: true },
    });
    const result = consistency(
      habit("h1", { type: "times_per_week", timesPerWeek: 3 }),
      lookup,
      7,
      "UTC",
      friday,
    );
    expect(result).toEqual({ pct: 100, done: 3, logged: 7, total: 7 });
  });

  it("caps pct at 100 when the user overshoots the target", () => {
    const lookup = lookupFrom({
      "h1_2026-04-13": { completed: true },
      "h1_2026-04-14": { completed: true },
      "h1_2026-04-15": { completed: true },
      "h1_2026-04-16": { completed: true },
      "h1_2026-04-17": { completed: true },
    });
    const result = consistency(
      habit("h1", { type: "times_per_week", timesPerWeek: 3 }),
      lookup,
      7,
      "UTC",
      friday,
    );
    expect(result.pct).toBe(100);
    expect(result.done).toBe(5);
  });

  it("reports partial progress when under target", () => {
    // 2 completions of 3-per-week target, 7-day window.
    // expected = 7 * 3/7 = 3. pct = round(2/3 * 100) = 67.
    const lookup = lookupFrom({
      "h1_2026-04-14": { completed: true },
      "h1_2026-04-17": { completed: true },
    });
    const result = consistency(
      habit("h1", { type: "times_per_week", timesPerWeek: 3 }),
      lookup,
      7,
      "UTC",
      friday,
    );
    expect(result).toEqual({ pct: 67, done: 2, logged: 7, total: 7 });
  });
});

describe("consistency — quantitative completion (fixes prototype over-count)", () => {
  const friday = new Date("2026-04-17T12:00:00Z");

  const quant: HabitForStats = {
    id: "hQ",
    type: "quantitative",
    target: 45,
    frequency: { type: "daily" },
    pausedAt: null,
  };

  it("counts only target-meeting logs toward done", () => {
    // 7-day daily window. 3 logs: one partial (below target), two at/above.
    // Old behavior: all 3 would count as done → 3/7 = 43%.
    // Fixed: only 2 count → 2/7 = 29%.
    const lookup = lookupFrom({
      "hQ_2026-04-13": { completed: true, quantity: 20 }, // partial
      "hQ_2026-04-15": { completed: true, quantity: 45 }, // at target
      "hQ_2026-04-17": { completed: true, quantity: 60 }, // above target
    });
    expect(consistency(quant, lookup, 7, "UTC", friday)).toEqual({
      pct: 29,
      done: 2,
      logged: 7,
      total: 7,
    });
  });
});

describe("frictionSummary", () => {
  const friday = new Date("2026-04-17T12:00:00Z");

  it("returns empty summary when there are no skips", () => {
    const result = frictionSummary(
      habit("h1", { type: "daily" }),
      () => undefined,
      30,
      "UTC",
      friday,
    );
    expect(result).toEqual({ misses: 0, topReasonId: null, topCount: 0 });
  });

  it("tallies skip reasons and surfaces the most common id", () => {
    // 3 skips in the daily window. too_tired x2, no_time x1.
    const lookup = lookupFrom({
      "h1_2026-04-14": { completed: false, frictionReason: "too_tired" },
      "h1_2026-04-15": { completed: false, frictionReason: "no_time" },
      "h1_2026-04-16": { completed: false, frictionReason: "too_tired" },
    });
    const result = frictionSummary(habit("h1", { type: "daily" }), lookup, 7, "UTC", friday);
    expect(result).toEqual({ misses: 3, topReasonId: "too_tired", topCount: 2 });
  });

  it("counts misses only on scheduled-and-unpaused days", () => {
    // weekdays habit. Sun 2026-04-12 has a skip log, but Sun is not scheduled.
    // Mon 2026-04-13 has a skip — counts. Tue 2026-04-14 paused (pausedAt = 14).
    const lookup = lookupFrom({
      "h1_2026-04-12": { completed: false, frictionReason: "weekend" },
      "h1_2026-04-13": { completed: false, frictionReason: "too_tired" },
      "h1_2026-04-14": { completed: false, frictionReason: "too_tired" },
    });
    const result = frictionSummary(
      habit("h1", { type: "weekdays" }, new Date("2026-04-14T00:00:00Z")),
      lookup,
      7,
      "UTC",
      friday,
    );
    expect(result).toEqual({ misses: 1, topReasonId: "too_tired", topCount: 1 });
  });

  it("ignores skips without a frictionReason (shouldn't happen per DB CHECK, but safe)", () => {
    const lookup = lookupFrom({
      "h1_2026-04-13": { completed: false, frictionReason: null },
      "h1_2026-04-14": { completed: false, frictionReason: "too_tired" },
    });
    const result = frictionSummary(habit("h1", { type: "daily" }), lookup, 7, "UTC", friday);
    // misses still 2 (both are skips); topReason tally only counts tagged one.
    expect(result).toEqual({ misses: 2, topReasonId: "too_tired", topCount: 1 });
  });
});
