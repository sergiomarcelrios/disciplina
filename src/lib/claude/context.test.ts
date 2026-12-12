/*
 * Golden-snapshot tests for the context builders (tasks 4.6 + 4.7).
 *
 * Uses Vitest inline snapshots so the expected prose lives right next
 * to the code that produced it — any drift surfaces on the next run
 * as a clear diff. The fixtures exercise every conditional branch of
 * the composers at least once so byte-identical output across the port
 * is verifiable.
 */
import { describe, expect, it } from "vitest";
import {
  composeHealthNarrative,
  composePracticeContext,
  composeWeekSnapshot,
  type HabitForContext,
  type HealthForContext,
  type PracticeContextState,
} from "./context";

const NOW = new Date("2026-04-18T17:00:00.000Z"); // Sat 10 AM Pacific
const TZ = "America/Los_Angeles";

// ── Shared fixture ──────────────────────────────────────────────────────

function makeHabit(
  overrides: Partial<HabitForContext> & Pick<HabitForContext, "id" | "name">,
): HabitForContext {
  return {
    type: "boolean",
    target: null,
    frequency: { type: "daily" },
    pausedAt: null,
    why: null,
    howToStart: null,
    identityIds: [],
    ...overrides,
  };
}

const FIXTURE: PracticeContextState = {
  profile: {
    name: "Test User",
    narrative: "The person who shows up before screens touch their hands.",
    coachingTone: "balanced",
    coachingNote: "prefers specifics over generalities",
    commitmentHorizon: "month",
    completedAt: new Date("2026-04-01T00:00:00.000Z"),
  },
  identities: [
    { id: "id_mover", name: "The person who moves" },
    { id: "id_student", name: "The student" },
  ],
  habits: [
    makeHabit({
      id: "h_walk",
      name: "Morning walk",
      frequency: { type: "daily" },
      identityIds: ["id_mover"],
      why: "Sun on skin before screens.",
      howToStart: "Shoes by the door.",
    }),
    makeHabit({
      id: "h_reading",
      name: "Focused reading",
      frequency: { type: "weekdays" },
      identityIds: ["id_student"],
    }),
    makeHabit({
      id: "h_weekly",
      name: "Weekly long session",
      frequency: { type: "custom_days", daysOfWeek: [7] }, // Sun only
      identityIds: ["id_student"],
    }),
    makeHabit({
      id: "h_paused",
      name: "Meditate",
      frequency: { type: "daily" },
      identityIds: ["id_student"],
      pausedAt: new Date("2026-04-04T00:00:00.000Z"),
    }),
  ],
  logs: [
    // Morning walk — completed 5 of last 7 days.
    {
      habitId: "h_walk",
      dateKey: "2026-04-12",
      completed: true,
      quantity: null,
      frictionReason: null,
    },
    {
      habitId: "h_walk",
      dateKey: "2026-04-13",
      completed: true,
      quantity: null,
      frictionReason: null,
    },
    {
      habitId: "h_walk",
      dateKey: "2026-04-14",
      completed: false,
      quantity: null,
      frictionReason: "no_time",
    },
    {
      habitId: "h_walk",
      dateKey: "2026-04-15",
      completed: true,
      quantity: null,
      frictionReason: null,
    },
    {
      habitId: "h_walk",
      dateKey: "2026-04-16",
      completed: false,
      quantity: null,
      frictionReason: "no_time",
    },
    {
      habitId: "h_walk",
      dateKey: "2026-04-17",
      completed: true,
      quantity: null,
      frictionReason: null,
    },
    {
      habitId: "h_walk",
      dateKey: "2026-04-18",
      completed: true,
      quantity: null,
      frictionReason: null,
    },
  ],
  reviews: [
    {
      dateKey: "2026-04-17",
      ts: new Date("2026-04-17T23:00:00.000Z"),
      didWell: "showed up early",
      fellShort: "ate late",
      tomorrow: "sleep first",
    },
    {
      dateKey: "2026-04-16",
      ts: new Date("2026-04-16T23:00:00.000Z"),
      didWell: "read for 40 minutes",
      fellShort: null,
      tomorrow: null,
    },
  ],
  weeklyReviews: [
    {
      weekKey: "2026-04-13",
      ts: new Date("2026-04-13T12:00:00.000Z"),
      answers: {
        "What did I build this week?": "the habit of starting before checking my phone",
        "Where did I drift?": "late nights again",
      },
    },
  ],
  protocol: {
    title: "Sleep reset",
    durationDays: 14,
    startedAt: new Date("2026-04-10T00:00:00.000Z"),
    phases: [
      { name: "Stabilize", startDay: 1, endDay: 7 },
      { name: "Deepen", startDay: 8, endDay: 14 },
    ],
  },
  routines: {
    morning: { optimizeFor: ["energy", "calm"] },
    evening: { optimizeFor: ["sleep"] },
  },
  health: {
    providers: { whoop: { connected: true } },
    dailyMetrics: {
      "2026-04-18": { sleepHours: 7.2, hrv: 55, rhr: 58, recoveryScore: 72 },
      "2026-04-17": { sleepHours: 8.1, hrv: 62, rhr: 55, recoveryScore: 80 },
      "2026-04-16": { sleepHours: 7.5, hrv: 58, rhr: 57, recoveryScore: 75 },
      "2026-04-15": { sleepHours: 6.8, hrv: 50, rhr: 60, recoveryScore: 62 },
      "2026-04-14": { sleepHours: 7.0, hrv: 54, rhr: 58, recoveryScore: 70 },
      "2026-04-13": { sleepHours: 7.8, hrv: 60, rhr: 55, recoveryScore: 78 },
      "2026-04-12": { sleepHours: 7.1, hrv: 53, rhr: 59, recoveryScore: 68 },
    },
  },
  focusSessionsThisWeek: [
    {
      practiceId: "box_breath",
      category: "breathing",
      completedAt: new Date("2026-04-17T12:00:00.000Z"),
    },
    {
      practiceId: "physiological_sigh",
      category: "breathing",
      completedAt: new Date("2026-04-16T09:00:00.000Z"),
    },
    {
      practiceId: "nsdr_10",
      category: "rest",
      completedAt: new Date("2026-04-14T20:00:00.000Z"),
    },
  ],
};

// ── composePracticeContext — full fixture (golden snapshot) ─────────────

describe("composePracticeContext — golden snapshot", () => {
  it("matches the prototype's prose shape across every branch", () => {
    const output = composePracticeContext(FIXTURE, { now: NOW, tz: TZ });
    expect(output).toMatchInlineSnapshot(`
      "PROFILE:
      Name: Test User
      The person who shows up before screens touch their hands.
      Coaching tone: balanced
      Note: prefers specifics over generalities
      Horizon: here for the month

      IDENTITIES BEING BUILT:
      · The person who moves
          – Morning walk (daily, 30d: 17%)
      · The student
          – Focused reading (weekdays, 30d: 0%)
          – Weekly long session (S, 30d: 0%)
          – Meditate (daily, 30d: 0%) [PAUSED]

      Paused habits: Meditate

      ACTIVE PROTOCOL: Sleep reset (day 9 of 14)
      Current phase: Deepen

      RECENT DAILY REVIEWS:
      2026-04-17: did well: "showed up early" | fell short: "ate late" | tomorrow: "sleep first"
      2026-04-16: did well: "read for 40 minutes"

      RECENT WEEKLY REVIEWS:
      Week of 2026-04-13:
        What did I build this week?: "the habit of starting before checking my phone"
        Where did I drift?: "late nights again"

      Morning routine: optimized for energy, calm
      Evening routine: optimized for sleep

      VITALS:
      Connected: whoop.
      Most recent day (today):
        Sleep: 7.2h
        HRV: 55ms
        RHR: 58bpm
        Recovery: 72%

      Focus this week: 3 (breathing 2, rest 1)"
    `);
  });

  it("includes the FOCUS block when a focusHabit is provided", () => {
    const focusHabit = FIXTURE.habits.find((h) => h.id === "h_walk")!;
    const output = composePracticeContext(FIXTURE, { focusHabit, now: NOW, tz: TZ });
    expect(output).toContain('FOCUS: The person is asking about "Morning walk" specifically.');
    expect(output).toContain("Why: Sun on skin before screens.");
    expect(output).toContain("Original start guidance: Shoes by the door.");
  });
});

// ── composePracticeContext — partial states ─────────────────────────────

describe("composePracticeContext — partial states", () => {
  it("omits the PROFILE block when onboarding isn't complete", () => {
    const state = {
      ...FIXTURE,
      profile: { ...FIXTURE.profile!, completedAt: null },
    };
    const output = composePracticeContext(state, { now: NOW, tz: TZ });
    expect(output).not.toContain("PROFILE:");
    expect(output).not.toContain("Name: Test User");
    // The rest of the sections still render.
    expect(output).toContain("IDENTITIES BEING BUILT:");
  });

  it("omits the ACTIVE PROTOCOL block when protocol is null", () => {
    const state = { ...FIXTURE, protocol: null };
    const output = composePracticeContext(state, { now: NOW, tz: TZ });
    expect(output).not.toContain("ACTIVE PROTOCOL:");
  });

  it("omits the VITALS block when no health provider is connected", () => {
    const state = { ...FIXTURE, health: null };
    const output = composePracticeContext(state, { now: NOW, tz: TZ });
    expect(output).not.toContain("VITALS:");
  });

  it("omits the PAUSED block when no habits are paused", () => {
    const state = {
      ...FIXTURE,
      habits: FIXTURE.habits.filter((h) => !h.pausedAt),
    };
    const output = composePracticeContext(state, { now: NOW, tz: TZ });
    expect(output).not.toContain("Paused habits:");
  });

  it("omits weekly + daily review blocks when none exist", () => {
    const state = { ...FIXTURE, reviews: [], weeklyReviews: [] };
    const output = composePracticeContext(state, { now: NOW, tz: TZ });
    expect(output).not.toContain("RECENT DAILY REVIEWS:");
    expect(output).not.toContain("RECENT WEEKLY REVIEWS:");
  });

  it("omits the entire profile section when profile is null", () => {
    const state = { ...FIXTURE, profile: null };
    const output = composePracticeContext(state, { now: NOW, tz: TZ });
    expect(output).not.toContain("PROFILE:");
  });
});

// ── composeHealthNarrative ──────────────────────────────────────────────

describe("composeHealthNarrative", () => {
  it("returns empty string when no providers are connected", () => {
    const health: HealthForContext = {
      providers: { whoop: { connected: false } },
      dailyMetrics: {},
    };
    expect(composeHealthNarrative(health, NOW, TZ)).toBe("");
  });

  it("returns empty string when health is null", () => {
    expect(composeHealthNarrative(null, NOW, TZ)).toBe("");
  });

  it("returns a connected-but-no-readings message when no metrics exist", () => {
    const health: HealthForContext = {
      providers: { whoop: { connected: true } },
      dailyMetrics: {},
    };
    expect(composeHealthNarrative(health, NOW, TZ)).toBe(
      "Connected: whoop. No recent readings yet.",
    );
  });

  it("prefers today's readings over yesterday's when both exist", () => {
    const health: HealthForContext = {
      providers: { oura: { connected: true } },
      dailyMetrics: {
        "2026-04-18": { sleepHours: 8 },
        "2026-04-17": { sleepHours: 6 },
      },
    };
    const output = composeHealthNarrative(health, NOW, TZ);
    expect(output).toContain("Most recent day (today):");
    expect(output).toContain("Sleep: 8h");
  });

  it("falls back to yesterday's readings when today has none", () => {
    const health: HealthForContext = {
      providers: { oura: { connected: true } },
      dailyMetrics: {
        "2026-04-17": { sleepHours: 7.5 },
      },
    };
    const output = composeHealthNarrative(health, NOW, TZ);
    expect(output).toContain("Most recent day (yesterday):");
    expect(output).toContain("Sleep: 7.5h");
  });

  it("includes delta vs 7d average only when |delta| >= 5%", () => {
    // Purpose-built fixture: sleep today = 8h, 7-day average ~= 7h (≈ +14%);
    // HRV today = 60, 7-day average ≈ 60 (flat → no delta).
    const health: HealthForContext = {
      providers: { oura: { connected: true } },
      dailyMetrics: {
        "2026-04-18": { sleepHours: 8, hrv: 60 },
        "2026-04-17": { sleepHours: 7, hrv: 60 },
        "2026-04-16": { sleepHours: 7, hrv: 60 },
        "2026-04-15": { sleepHours: 7, hrv: 60 },
        "2026-04-14": { sleepHours: 7, hrv: 60 },
        "2026-04-13": { sleepHours: 7, hrv: 60 },
        "2026-04-12": { sleepHours: 7, hrv: 60 },
      },
    };
    const output = composeHealthNarrative(health, NOW, TZ);
    expect(output).toContain("Sleep: 8h (+14% vs 7d avg)"); // above threshold
    // Flat delta → no "(…% vs 7d avg)" suffix on HRV.
    expect(output).toContain("HRV: 60ms");
    expect(output).not.toMatch(/HRV: 60ms \(/);
  });
});

// ── composeWeekSnapshot ────────────────────────────────────────────────

describe("composeWeekSnapshot", () => {
  it("builds a snapshot for the current week", () => {
    const snap = composeWeekSnapshot(FIXTURE, "2026-04-13", NOW, TZ);

    expect(snap.weekKey).toBe("2026-04-13");
    expect(snap.identities).toEqual(["The person who moves", "The student"]);
    expect(snap.weeklyReview?.weekKey).toBe("2026-04-13");
    expect(snap.protocol?.title).toBe("Sleep reset");
  });

  it("counts Morning walk stats for this week", () => {
    const snap = composeWeekSnapshot(FIXTURE, "2026-04-13", NOW, TZ);
    const walk = snap.habits.find((h) => h.name === "Morning walk");
    expect(walk).toBeDefined();
    // Walk is daily; this week runs 2026-04-13 (Mon) through 2026-04-18 (Sat = today).
    // All 6 of those days have logs; 4 completed, 2 skipped.
    expect(walk?.scheduled).toBe(6);
    expect(walk?.completions).toBe(4);
    expect(walk?.skipped).toBe(2);
    expect(walk?.pct).toBe(67);
    expect(walk?.topSkip).toBe("no_time");
  });

  it("omits paused habits", () => {
    const snap = composeWeekSnapshot(FIXTURE, "2026-04-13", NOW, TZ);
    expect(snap.habits.find((h) => h.name === "Meditate")).toBeUndefined();
  });

  it("stops counting days past `now`", () => {
    // If `now` is Tuesday of the week, only Mon+Tue count.
    const tuesdayMorning = new Date("2026-04-14T17:00:00.000Z");
    const snap = composeWeekSnapshot(FIXTURE, "2026-04-13", tuesdayMorning, TZ);
    const walk = snap.habits.find((h) => h.name === "Morning walk");
    expect(walk?.scheduled).toBe(2);
  });

  it("handles a weekdays-only habit correctly", () => {
    // Focused reading is weekdays; Mon-Fri should be scheduled, weekend not.
    // Current week: Mon 2026-04-13 through Sat 2026-04-18 (today).
    // Scheduled days in that range: Mon, Tue, Wed, Thu, Fri = 5.
    const snap = composeWeekSnapshot(FIXTURE, "2026-04-13", NOW, TZ);
    const reading = snap.habits.find((h) => h.name === "Focused reading");
    expect(reading?.scheduled).toBe(5);
  });

  it("handles a custom_days (Sun-only) habit", () => {
    // Weekly long session is custom_days [7] = Sun only. No Sundays have
    // elapsed in this week yet (today is Saturday). Scheduled: 0.
    const snap = composeWeekSnapshot(FIXTURE, "2026-04-13", NOW, TZ);
    const weekly = snap.habits.find((h) => h.name === "Weekly long session");
    expect(weekly?.scheduled).toBe(0);
  });
});
