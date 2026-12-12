import { describe, expect, it } from "vitest";

import { createHabitSchema, updateHabitSchema } from "./habit";

/*
 * Zod v4 changed z.record(enum, value) to require every enum key — the
 * DTO schema already uses .partialRecord for this reason. These tests
 * pin the same behavior on the input schema so a Mon/Wed/Fri workout
 * with only {1,3,5} in scheduledTimeByDay continues to round-trip
 * through create + update without 400-ing on "expected string,
 * received undefined" for the other four days.
 */

const BASE = {
  name: "Lift weights",
  identityIds: ["id-1"],
  type: "quantitative" as const,
  unit: "minutes",
  target: 45,
  frequency: { type: "times_per_week" as const, timesPerWeek: 3 },
  why: "",
  howToStart: "",
  keepGoing: "",
  durationMinutes: 45,
  scheduledTime: null,
};

describe("habit input schema — partial scheduledTimeByDay", () => {
  it("createHabitSchema accepts a subset of ISO day keys", () => {
    const parsed = createHabitSchema.safeParse({
      ...BASE,
      scheduledTimeByDay: { "1": "17:00", "3": "17:00", "5": "17:00" },
    });
    expect(parsed.success).toBe(true);
  });

  it("updateHabitSchema accepts the same partial record", () => {
    const parsed = updateHabitSchema.safeParse({
      scheduledTimeByDay: { "1": "17:00", "3": "17:00", "5": "17:00" },
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects an invalid HH:MM value inside a partial record", () => {
    const parsed = createHabitSchema.safeParse({
      ...BASE,
      scheduledTimeByDay: { "1": "25:99" },
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects an unknown day key", () => {
    const parsed = createHabitSchema.safeParse({
      ...BASE,
      scheduledTimeByDay: { "8": "17:00" },
    });
    expect(parsed.success).toBe(false);
  });
});
