import { describe, expect, it } from "vitest";

import { buildWeekSchedule, weekKeyToDateKeys, ISO_DOW_SHORT } from "./weekSchedule";
import type { LogLookup } from "./types";

const TZ = "America/New_York";
const WEEK = "2026-04-13"; // Monday 2026-04-13 .. Sunday 2026-04-19

// A small habit factory — the helper is structurally typed so partial
// fixtures are fine as long as they cover the fields shouldShowOnDate +
// getScheduledTimeForDate read.
function habit(overrides: Partial<TestHabit>): TestHabit {
  return {
    id: "h-test",
    name: "x",
    type: "boolean",
    target: null,
    pausedAt: null,
    scheduledTime: null,
    scheduledTimeByDay: null,
    frequency: { type: "daily" },
    ...overrides,
  };
}

interface TestHabit {
  id: string;
  name: string;
  type: "boolean" | "quantitative";
  target: number | null;
  pausedAt: Date | null;
  scheduledTime: string | null;
  scheduledTimeByDay: Record<string, string> | null;
  frequency:
    | { type: "daily" }
    | { type: "weekdays" }
    | { type: "custom_days"; daysOfWeek: number[] }
    | { type: "times_per_week"; timesPerWeek: number };
}

const emptyLookup: LogLookup = () => undefined;

describe("weekKeyToDateKeys", () => {
  it("returns seven consecutive ISO-Monday-starting date keys", () => {
    expect(weekKeyToDateKeys("2026-04-13")).toEqual([
      "2026-04-13",
      "2026-04-14",
      "2026-04-15",
      "2026-04-16",
      "2026-04-17",
      "2026-04-18",
      "2026-04-19",
    ]);
  });
});

describe("ISO_DOW_SHORT", () => {
  it("uses a 1-indexed layout (Mon=1..Sun=7)", () => {
    expect(ISO_DOW_SHORT[1]).toBe("Mon");
    expect(ISO_DOW_SHORT[7]).toBe("Sun");
  });
});

describe("buildWeekSchedule — frequency types", () => {
  it("shows a daily habit on every day", () => {
    const h = habit({ id: "h1", frequency: { type: "daily" } });
    const week = buildWeekSchedule(WEEK, [h], emptyLookup, TZ);
    for (const day of week) {
      expect(day.habits.map((e) => e.habit.id)).toEqual(["h1"]);
    }
  });

  it("hides a weekdays habit on Saturday + Sunday", () => {
    const h = habit({ id: "wh", frequency: { type: "weekdays" } });
    const week = buildWeekSchedule(WEEK, [h], emptyLookup, TZ);
    expect(week[0]!.habits).toHaveLength(1); // Mon
    expect(week[4]!.habits).toHaveLength(1); // Fri
    expect(week[5]!.habits).toHaveLength(0); // Sat
    expect(week[6]!.habits).toHaveLength(0); // Sun
  });

  it("honors a custom_days subset", () => {
    const h = habit({
      id: "wf",
      frequency: { type: "custom_days", daysOfWeek: [1, 3, 5] }, // Mon/Wed/Fri
    });
    const week = buildWeekSchedule(WEEK, [h], emptyLookup, TZ);
    const visibleDays = week.filter((d) => d.habits.length > 0).map((d) => d.isoDow);
    expect(visibleDays).toEqual([1, 3, 5]);
  });

  it("shows a times_per_week habit on every day until the weekly cap is hit", () => {
    const h = habit({
      id: "gym",
      frequency: { type: "times_per_week", timesPerWeek: 3 },
    });
    // Two completed logs (Mon + Wed). Cap=3 → still visible on Thu/Fri/Sat/Sun
    // (the cap hasn't been reached); also visible on Mon/Wed (the days
    // with a log, so the user can see/edit).
    const completedDays = new Set(["2026-04-13", "2026-04-15"]);
    const lookup: LogLookup = (_hid, dk) => (completedDays.has(dk) ? doneLog(dk) : undefined);
    const week = buildWeekSchedule(WEEK, [h], lookup, TZ);
    const visible = week.filter((d) => d.habits.length > 0).map((d) => d.dateKey);
    expect(visible).toEqual([
      "2026-04-13", // Mon (logged)
      "2026-04-14", // Tue
      "2026-04-15", // Wed (logged)
      "2026-04-16", // Thu
      "2026-04-17", // Fri
      "2026-04-18", // Sat
      "2026-04-19", // Sun
    ]);
  });

  it("hides a paused habit on every day", () => {
    const h = habit({ id: "p", pausedAt: new Date("2026-04-12") });
    const week = buildWeekSchedule(WEEK, [h], emptyLookup, TZ);
    for (const day of week) expect(day.habits).toHaveLength(0);
  });
});

describe("buildWeekSchedule — time resolution", () => {
  it("uses scheduledTime as the default when no per-day override", () => {
    const h = habit({ id: "walk", scheduledTime: "07:30" });
    const week = buildWeekSchedule(WEEK, [h], emptyLookup, TZ);
    for (const day of week) {
      expect(day.habits[0]!.time).toBe("07:30");
      expect(day.habits[0]!.timeMinutes).toBe(7 * 60 + 30);
    }
  });

  it("per-day override wins over the default", () => {
    const h = habit({
      id: "lift",
      scheduledTime: "12:00",
      scheduledTimeByDay: { "1": "17:00", "3": "17:00", "5": "17:00" },
    });
    const week = buildWeekSchedule(WEEK, [h], emptyLookup, TZ);
    expect(week[0]!.habits[0]!.time).toBe("17:00"); // Mon override
    expect(week[1]!.habits[0]!.time).toBe("12:00"); // Tue default
    expect(week[2]!.habits[0]!.time).toBe("17:00"); // Wed override
  });

  it("sorts multi-habit days by time-of-day ascending; untimed last", () => {
    const a = habit({ id: "a", scheduledTime: "18:00" });
    const b = habit({ id: "b", scheduledTime: "07:00" });
    const c = habit({ id: "c", scheduledTime: null });
    const week = buildWeekSchedule(WEEK, [a, b, c], emptyLookup, TZ);
    expect(week[0]!.habits.map((e) => e.habit.id)).toEqual(["b", "a", "c"]);
  });
});

// ── helpers ────────────────────────────────────────────────────────────

function doneLog(dk: string) {
  return {
    id: "log-" + dk,
    habitId: "gym",
    dateKey: dk,
    ts: `${dk}T12:00:00Z`,
    completed: true,
    quantity: null,
    frictionReason: null,
  };
}
