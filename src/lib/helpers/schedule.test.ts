/*
 * Tests for src/lib/helpers/schedule.ts.
 *
 * Invariants:
 *   - All day-of-week numbers are ISO 1..7 (Mon..Sun), per D6.
 *   - All date-dependent helpers take the user's IANA timezone; local
 *     `date.getDay()` is BANNED (leaks server tz).
 */
import { describe, expect, it } from "vitest";
import { getScheduledDays, getScheduledTimeForDate, isScheduledForDate } from "./schedule";
import type { Frequency } from "@/lib/schemas/habit";
import type { HabitForSchedule } from "./types";

const baseHabit: HabitForSchedule = {
  scheduledTime: null,
  scheduledTimeByDay: null,
  frequency: { type: "daily" },
};

describe("getScheduledDays (ISO 1=Mon..7=Sun)", () => {
  it("returns every day for daily", () => {
    expect(getScheduledDays({ type: "daily" })).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("returns Mon-Fri for weekdays", () => {
    expect(getScheduledDays({ type: "weekdays" })).toEqual([1, 2, 3, 4, 5]);
  });

  it("returns the sorted list for custom_days", () => {
    expect(getScheduledDays({ type: "custom_days", daysOfWeek: [7, 1, 3] })).toEqual([1, 3, 7]);
  });

  it("returns every day for times_per_week (any day is eligible)", () => {
    expect(getScheduledDays({ type: "times_per_week", timesPerWeek: 3 })).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it("does not mutate the input daysOfWeek array", () => {
    const frequency = {
      type: "custom_days" as const,
      daysOfWeek: [7, 1, 3],
    };
    getScheduledDays(frequency);
    expect(frequency.daysOfWeek).toEqual([7, 1, 3]);
  });
});

describe("getScheduledTimeForDate", () => {
  // 2026-04-17 is a Friday (ISO 5). Choose a UTC time far from midnight so
  // LA/Tokyo stay on the same calendar day for this date.
  const fridayNoonUtc = new Date("2026-04-17T12:00:00Z");

  it("returns the default scheduledTime when no per-day override exists", () => {
    const habit: HabitForSchedule = { ...baseHabit, scheduledTime: "07:00" };
    expect(getScheduledTimeForDate(habit, fridayNoonUtc, "UTC")).toBe("07:00");
  });

  it("returns null when neither default nor override is set", () => {
    expect(getScheduledTimeForDate(baseHabit, fridayNoonUtc, "UTC")).toBeNull();
  });

  it("prefers a per-day override over the default", () => {
    const habit: HabitForSchedule = {
      ...baseHabit,
      scheduledTime: "07:00",
      scheduledTimeByDay: { "5": "06:30" }, // Friday override
    };
    expect(getScheduledTimeForDate(habit, fridayNoonUtc, "UTC")).toBe("06:30");
  });

  it("falls back to the default when the override for that day is absent", () => {
    const habit: HabitForSchedule = {
      ...baseHabit,
      scheduledTime: "07:00",
      scheduledTimeByDay: { "1": "06:30" }, // Monday only
    };
    expect(getScheduledTimeForDate(habit, fridayNoonUtc, "UTC")).toBe("07:00");
  });

  it("resolves ISO day-of-week in the user's timezone (LA late-night is still Fri locally)", () => {
    // Sat 04:00 UTC = Fri 21:00 LA. Override keyed by ISO day should pick
    // Friday (5) in LA's calendar, not Saturday (6) as UTC sees it.
    const satEarlyUtc = new Date("2026-04-18T04:00:00Z");
    const habit: HabitForSchedule = {
      ...baseHabit,
      scheduledTime: "07:00",
      scheduledTimeByDay: { "5": "06:30", "6": "09:00" },
    };
    expect(getScheduledTimeForDate(habit, satEarlyUtc, "America/Los_Angeles")).toBe("06:30");
    expect(getScheduledTimeForDate(habit, satEarlyUtc, "UTC")).toBe("09:00");
  });

  it("treats an empty-string override as absent", () => {
    const habit: HabitForSchedule = {
      ...baseHabit,
      scheduledTime: "07:00",
      scheduledTimeByDay: { "5": "" },
    };
    expect(getScheduledTimeForDate(habit, fridayNoonUtc, "UTC")).toBe("07:00");
  });
});

describe("isScheduledForDate (pure calendar eligibility, ignores pause state)", () => {
  // ISO dow quick reference for these fixtures:
  //   2026-04-13 Mon(1) | 14 Tue(2) | 15 Wed(3) | 16 Thu(4) | 17 Fri(5)
  //   2026-04-18 Sat(6) | 19 Sun(7)
  const monday = new Date("2026-04-13T12:00:00Z");
  const saturday = new Date("2026-04-18T12:00:00Z");
  const sunday = new Date("2026-04-19T12:00:00Z");

  const freq = (f: Frequency): Frequency => f;

  it("daily → always true", () => {
    expect(isScheduledForDate(freq({ type: "daily" }), monday, "UTC")).toBe(true);
    expect(isScheduledForDate(freq({ type: "daily" }), sunday, "UTC")).toBe(true);
  });

  it("weekdays → Mon-Fri only", () => {
    expect(isScheduledForDate(freq({ type: "weekdays" }), monday, "UTC")).toBe(true);
    expect(isScheduledForDate(freq({ type: "weekdays" }), saturday, "UTC")).toBe(false);
    expect(isScheduledForDate(freq({ type: "weekdays" }), sunday, "UTC")).toBe(false);
  });

  it("custom_days → matches ISO dow list", () => {
    const f = freq({ type: "custom_days", daysOfWeek: [1, 3, 5] }); // Mon/Wed/Fri
    expect(isScheduledForDate(f, monday, "UTC")).toBe(true);
    expect(isScheduledForDate(f, saturday, "UTC")).toBe(false);
  });

  it("times_per_week → every day is eligible (completion cap lives elsewhere)", () => {
    const f = freq({ type: "times_per_week", timesPerWeek: 3 });
    expect(isScheduledForDate(f, monday, "UTC")).toBe(true);
    expect(isScheduledForDate(f, saturday, "UTC")).toBe(true);
    expect(isScheduledForDate(f, sunday, "UTC")).toBe(true);
  });

  it("resolves the day-of-week in the user's TZ", () => {
    // Sat 04:00 UTC = Fri 21:00 LA.
    const satEarlyUtc = new Date("2026-04-18T04:00:00Z");
    const f = freq({ type: "weekdays" });
    expect(isScheduledForDate(f, satEarlyUtc, "UTC")).toBe(false); // Sat in UTC
    expect(isScheduledForDate(f, satEarlyUtc, "America/Los_Angeles")).toBe(true); // Fri in LA
  });
});
