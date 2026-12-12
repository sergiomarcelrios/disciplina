/*
 * Pure prompt-composition tests. No SDK, no DB — just verifies the
 * system prompt picks up coachingTone + coachingNote and the user
 * prompt assembles the habit context block in the prototype's order.
 */
import { describe, expect, it } from "vitest";
import { sessionPlanSystemPrompt, sessionPlanUserPrompt } from "./session-plan";
import type { HabitDto } from "@/lib/schemas/api-today";

const HABIT: HabitDto = {
  id: "h1",
  name: "Lift weights",
  type: "quantitative",
  unit: "minutes",
  target: 45,
  frequency: { type: "times_per_week", timesPerWeek: 3 },
  scheduledTime: "17:00",
  scheduledTimeByDay: null,
  durationMinutes: 45,
  pausedAt: null,
  identities: [{ id: "id_a", name: "The person who moves", isPrimary: true }],
  why: "Keep the hardware through the decades.",
  howToStart: "Shoes on. Bar loaded with 95.",
  keepGoing: "Two warm-up sets, then work sets.",
  sessionPlan: null,
};

describe("sessionPlanSystemPrompt", () => {
  it("defaults coaching tone to 'balanced' when profile is null", () => {
    const out = sessionPlanSystemPrompt(null);
    expect(out).toContain("Coaching tone: balanced");
  });

  it("uses the profile's coachingTone when present", () => {
    const out = sessionPlanSystemPrompt({
      coachingTone: "warm",
      coachingNote: null,
    });
    expect(out).toContain("Coaching tone: warm");
  });

  it("appends the coachingNote on its own line when present", () => {
    const out = sessionPlanSystemPrompt({
      coachingTone: "balanced",
      coachingNote: "prefers specifics over generalities",
    });
    expect(out).toContain("Note about this person: prefers specifics over generalities");
  });

  it("omits the note line entirely when coachingNote is null or empty", () => {
    expect(sessionPlanSystemPrompt({ coachingTone: "balanced", coachingNote: null })).not.toContain(
      "Note about this person",
    );
    expect(sessionPlanSystemPrompt({ coachingTone: "balanced", coachingNote: "" })).not.toContain(
      "Note about this person",
    );
    expect(
      sessionPlanSystemPrompt({ coachingTone: "balanced", coachingNote: "   " }),
    ).not.toContain("Note about this person");
  });

  it("always carries the prototype's editorial constraints (2-4 sentences, no sign-off)", () => {
    const out = sessionPlanSystemPrompt(null);
    expect(out).toContain("2 to 4 sentences");
    expect(out).toContain("No pep talks, no questions, no sign-off");
  });
});

describe("sessionPlanUserPrompt — generate", () => {
  it("composes the habit context block in the prototype's order", () => {
    const out = sessionPlanUserPrompt({ habit: HABIT, mode: "generate" });
    const lines = out.split("\n");
    expect(lines[0]).toBe("Practice: Lift weights");
    expect(lines[1]).toBe("Duration: about 45 minutes");
    expect(lines[2]).toBe("Why it matters: Keep the hardware through the decades.");
    expect(lines[3]).toBe("How to begin: Shoes on. Bar loaded with 95.");
    expect(lines[4]).toBe("Keep going: Two warm-up sets, then work sets.");
  });

  it("ends with the explicit 'write the plan now' instruction", () => {
    const out = sessionPlanUserPrompt({ habit: HABIT, mode: "generate" });
    expect(out).toMatch(/Write the plan for this one session now\.$/);
  });

  it("includes narrative when provided", () => {
    const out = sessionPlanUserPrompt({
      habit: HABIT,
      narrative: "The person who shows up before screens.",
      mode: "generate",
    });
    expect(out).toContain("Background: The person who shows up before screens.");
  });

  it("omits optional habit lines when their fields are empty", () => {
    const sparse: HabitDto = {
      ...HABIT,
      durationMinutes: null,
      why: "",
      howToStart: "",
      keepGoing: "",
    };
    const out = sessionPlanUserPrompt({ habit: sparse, mode: "generate" });
    expect(out).not.toContain("Duration:");
    expect(out).not.toContain("Why it matters:");
    expect(out).not.toContain("How to begin:");
    expect(out).not.toContain("Keep going:");
    expect(out).toMatch(/Write the plan for this one session now\.$/);
  });
});

describe("sessionPlanUserPrompt — revise", () => {
  it("includes the existing plan + the new context paragraph", () => {
    const out = sessionPlanUserPrompt({
      habit: HABIT,
      mode: "revise",
      existingPlan: "Two warm-ups then 3 sets of 5.",
      newContext: "Slept badly — keep volume low.",
    });
    expect(out).toContain('"Two warm-ups then 3 sets of 5."');
    expect(out).toContain('"Slept badly — keep volume low."');
    expect(out).toMatch(/Write a revised plan that respects the new context/);
  });

  it("trims whitespace on the new context", () => {
    const out = sessionPlanUserPrompt({
      habit: HABIT,
      mode: "revise",
      existingPlan: "x",
      newContext: "   tired today   ",
    });
    expect(out).toContain('"tired today"');
  });
});
