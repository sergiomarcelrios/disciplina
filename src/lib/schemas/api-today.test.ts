/*
 * Tests for the /api/today response schema.
 *
 * The schema is the wire contract — both server (on build) and client (on
 * receive) parse through it. Invariants that are hard to catch at the type
 * system level are encoded via Zod `refine` and should fail *loudly* here.
 */
import { describe, expect, it } from "vitest";
import { habitDtoSchema, logDtoSchema, todayDataSchema } from "./api-today";

const validHabit = {
  id: "hab_abc",
  name: "Morning walk",
  type: "boolean" as const,
  unit: null,
  target: null,
  frequency: { type: "daily" as const },
  scheduledTime: "07:00",
  scheduledTimeByDay: null,
  durationMinutes: 30,
  pausedAt: null,
  identities: [{ id: "id_a", name: "The person who moves", isPrimary: true }],
  why: "",
  howToStart: "",
  keepGoing: "",
  sessionPlan: null,
};

const validLog = {
  id: "log_abc",
  habitId: "hab_abc",
  dateKey: "2026-04-17",
  ts: "2026-04-17T14:30:00.000Z",
  completed: true,
  quantity: null,
  frictionReason: null,
};

describe("habitDtoSchema", () => {
  it("accepts a minimal valid habit", () => {
    expect(() => habitDtoSchema.parse(validHabit)).not.toThrow();
  });

  it("rejects scheduledTimeByDay keys outside '1'..'7'", () => {
    const bad = { ...validHabit, scheduledTimeByDay: { "0": "07:00" } };
    expect(() => habitDtoSchema.parse(bad)).toThrow();
  });

  it("accepts a partial scheduledTimeByDay (only some of the ISO days set)", () => {
    // Real case: a times_per_week habit with Mon/Wed/Fri overrides only.
    const partial = {
      ...validHabit,
      scheduledTimeByDay: { "1": "17:00", "3": "17:00", "5": "17:00" },
    };
    expect(() => habitDtoSchema.parse(partial)).not.toThrow();
  });

  it("rejects scheduledTime that isn't HH:MM", () => {
    const bad = { ...validHabit, scheduledTime: "7:00" };
    expect(() => habitDtoSchema.parse(bad)).toThrow();
  });

  it("accepts a quantitative habit with unit + target", () => {
    expect(() =>
      habitDtoSchema.parse({
        ...validHabit,
        type: "quantitative",
        unit: "minutes",
        target: 45,
      }),
    ).not.toThrow();
  });

  it("rejects quantitative without unit/target (DB CHECK mirror)", () => {
    expect(() =>
      habitDtoSchema.parse({ ...validHabit, type: "quantitative", unit: null, target: null }),
    ).toThrow();
  });
});

describe("logDtoSchema", () => {
  it("accepts a completed log with no reason", () => {
    expect(() => logDtoSchema.parse(validLog)).not.toThrow();
  });

  it("accepts a skipped log that carries a reason", () => {
    const skipped = {
      ...validLog,
      completed: false,
      frictionReason: "forgot",
    };
    expect(() => logDtoSchema.parse(skipped)).not.toThrow();
  });

  it("rejects a skipped log without a reason (mirrors DB CHECK)", () => {
    const bad = { ...validLog, completed: false, frictionReason: null };
    expect(() => logDtoSchema.parse(bad)).toThrow();
  });

  it("rejects a malformed dateKey", () => {
    const bad = { ...validLog, dateKey: "2026/04/17" };
    expect(() => logDtoSchema.parse(bad)).toThrow();
  });
});

describe("todayDataSchema", () => {
  it("round-trips an empty payload", () => {
    expect(() => todayDataSchema.parse({ habits: [], logs: [] })).not.toThrow();
  });

  it("round-trips a realistic payload", () => {
    expect(() => todayDataSchema.parse({ habits: [validHabit], logs: [validLog] })).not.toThrow();
  });
});
