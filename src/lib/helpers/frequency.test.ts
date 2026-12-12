/*
 * Tests for src/lib/helpers/frequency.ts.
 *
 * These helpers combine `schedule.ts` calendar checks with pause state and
 * completion history (via LogLookup). All DOW handling is ISO 1..7.
 */
import { describe, expect, it } from "vitest";
import { describeFrequency, shouldShowOnDate, timesCompletedThisWeek } from "./frequency";
import type { Frequency } from "@/lib/schemas/habit";
import type { HabitForStats, LogForStats, LogLookup } from "./types";

const freq = (f: Frequency): Frequency => f;

/** Build a LogLookup from an `${id}_${dateKey}` map — mirrors the prototype's
 *  key shape so fixtures stay readable. */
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

describe("describeFrequency", () => {
  it("names the simple built-ins", () => {
    expect(describeFrequency(freq({ type: "daily" }))).toBe("daily");
    expect(describeFrequency(freq({ type: "weekdays" }))).toBe("weekdays");
  });

  it("formats times_per_week with the target count", () => {
    expect(describeFrequency(freq({ type: "times_per_week", timesPerWeek: 3 }))).toBe("3x / week");
    expect(describeFrequency(freq({ type: "times_per_week", timesPerWeek: 1 }))).toBe("1x / week");
  });

  it("maps custom_days to single-letter labels using ISO dow (Mon-first)", () => {
    // [1,3,5] = Mon Wed Fri
    expect(describeFrequency(freq({ type: "custom_days", daysOfWeek: [1, 3, 5] }))).toBe("M W F");
  });

  it("sorts custom_days regardless of input order", () => {
    // [5,1,3] should come out as Mon Wed Fri
    expect(describeFrequency(freq({ type: "custom_days", daysOfWeek: [5, 1, 3] }))).toBe("M W F");
  });

  it("uses S for Sat and Sun (letter collision matches the prototype UI)", () => {
    // [6,7] = Sat Sun → "S S"
    expect(describeFrequency(freq({ type: "custom_days", daysOfWeek: [6, 7] }))).toBe("S S");
  });

  it("collapses all-seven custom_days to 'daily'", () => {
    expect(
      describeFrequency(freq({ type: "custom_days", daysOfWeek: [1, 2, 3, 4, 5, 6, 7] })),
    ).toBe("daily");
  });
});

describe("timesCompletedThisWeek", () => {
  // ISO Monday of the week containing these refDates = 2026-04-13.
  // ISO week: Mon 13, Tue 14, Wed 15, Thu 16, Fri 17, Sat 18, Sun 19.
  const fridayNoonUtc = new Date("2026-04-17T12:00:00Z");

  const bool = (id: string, f: Frequency): HabitForStats => ({
    id,
    type: "boolean",
    target: null,
    frequency: f,
    pausedAt: null,
  });

  it("counts completed logs across the ISO week containing refDate", () => {
    const lookup = lookupFrom({
      "h1_2026-04-13": { completed: true },
      "h1_2026-04-14": { completed: true },
      "h1_2026-04-16": { completed: true },
    });
    const h = bool("h1", { type: "daily" });
    expect(timesCompletedThisWeek(h, lookup, fridayNoonUtc, "UTC")).toBe(3);
  });

  it("ignores non-completed logs", () => {
    const lookup = lookupFrom({
      "h1_2026-04-13": { completed: true },
      "h1_2026-04-14": { completed: false, frictionReason: "too_tired" },
      "h1_2026-04-15": { completed: true },
    });
    const h = bool("h1", { type: "daily" });
    expect(timesCompletedThisWeek(h, lookup, fridayNoonUtc, "UTC")).toBe(2);
  });

  it("returns 0 when there are no logs this week", () => {
    const h = bool("h1", { type: "daily" });
    expect(timesCompletedThisWeek(h, () => undefined, fridayNoonUtc, "UTC")).toBe(0);
  });

  it("does not bleed in logs from the prior week", () => {
    const lookup = lookupFrom({
      "h1_2026-04-12": { completed: true },
      "h1_2026-04-13": { completed: true },
    });
    const h = bool("h1", { type: "daily" });
    expect(timesCompletedThisWeek(h, lookup, fridayNoonUtc, "UTC")).toBe(1);
  });

  it("scopes counting to the given habitId (ignores other habits)", () => {
    const lookup = lookupFrom({
      "h1_2026-04-14": { completed: true },
      "h2_2026-04-15": { completed: true },
      "h2_2026-04-16": { completed: true },
    });
    expect(
      timesCompletedThisWeek(bool("h1", { type: "daily" }), lookup, fridayNoonUtc, "UTC"),
    ).toBe(1);
    expect(
      timesCompletedThisWeek(bool("h2", { type: "daily" }), lookup, fridayNoonUtc, "UTC"),
    ).toBe(2);
  });

  it("resolves the week boundary in the user's TZ", () => {
    const mondayEarlyUtc = new Date("2026-04-20T05:00:00Z");
    const lookup = lookupFrom({ "h1_2026-04-19": { completed: true } });
    const h = bool("h1", { type: "daily" });
    expect(timesCompletedThisWeek(h, lookup, mondayEarlyUtc, "UTC")).toBe(0);
    expect(timesCompletedThisWeek(h, lookup, mondayEarlyUtc, "America/Los_Angeles")).toBe(1);
  });

  it("quantitative: only target-meeting logs count toward the weekly cap", () => {
    // The fix: a partial-quantity log (with completed:true per DB CHECK)
    // no longer counts as a completion for times_per_week cap purposes.
    const quant: HabitForStats = {
      id: "hQ",
      type: "quantitative",
      target: 45,
      frequency: { type: "times_per_week", timesPerWeek: 3 },
      pausedAt: null,
    };
    const lookup = lookupFrom({
      "hQ_2026-04-13": { completed: true, quantity: 20 }, // below target → not done
      "hQ_2026-04-15": { completed: true, quantity: 45 }, // at target → done
      "hQ_2026-04-17": { completed: true, quantity: 60 }, // above target → done
    });
    expect(timesCompletedThisWeek(quant, lookup, fridayNoonUtc, "UTC")).toBe(2);
  });
});

describe("shouldShowOnDate", () => {
  const friday = new Date("2026-04-17T12:00:00Z"); // ISO dow 5
  const sunday = new Date("2026-04-19T12:00:00Z"); // ISO dow 7
  const noLogs: LogLookup = () => undefined;

  const habit = (id: string, f: Frequency, pausedAt: Date | null = null): HabitForStats => ({
    id,
    type: "boolean",
    target: null,
    frequency: f,
    pausedAt,
  });

  it("hides paused habits even if they would otherwise show", () => {
    const pausedDaily = habit("h1", { type: "daily" }, new Date("2026-04-01T00:00:00Z"));
    expect(shouldShowOnDate(pausedDaily, noLogs, friday, "UTC")).toBe(false);
  });

  it("delegates calendar-frequency habits to isScheduledForDate", () => {
    expect(shouldShowOnDate(habit("h1", { type: "daily" }), noLogs, friday, "UTC")).toBe(true);
    expect(shouldShowOnDate(habit("h1", { type: "weekdays" }), noLogs, sunday, "UTC")).toBe(false);
    expect(
      shouldShowOnDate(
        habit("h1", { type: "custom_days", daysOfWeek: [1, 3] }),
        noLogs,
        friday,
        "UTC",
      ),
    ).toBe(false);
  });

  it("times_per_week: shows while under the weekly cap", () => {
    const tpw = habit("h1", { type: "times_per_week", timesPerWeek: 3 });
    const lookup = lookupFrom({
      "h1_2026-04-13": { completed: true },
      "h1_2026-04-14": { completed: true },
    });
    expect(shouldShowOnDate(tpw, lookup, friday, "UTC")).toBe(true);
  });

  it("times_per_week: hides once the cap is hit and there's no log today", () => {
    const tpw = habit("h1", { type: "times_per_week", timesPerWeek: 3 });
    const lookup = lookupFrom({
      "h1_2026-04-13": { completed: true },
      "h1_2026-04-14": { completed: true },
      "h1_2026-04-15": { completed: true },
    });
    expect(shouldShowOnDate(tpw, lookup, friday, "UTC")).toBe(false);
  });

  it("times_per_week: keeps showing on days where a log already exists (completed or skipped)", () => {
    const tpw = habit("h1", { type: "times_per_week", timesPerWeek: 3 });
    // Cap already hit this week, but the user logged something today (even a skip).
    const completedAtCap = lookupFrom({
      "h1_2026-04-13": { completed: true },
      "h1_2026-04-14": { completed: true },
      "h1_2026-04-15": { completed: true },
      "h1_2026-04-17": { completed: false, frictionReason: "too_tired" },
    });
    expect(shouldShowOnDate(tpw, completedAtCap, friday, "UTC")).toBe(true);
  });
});
