/*
 * Pure prompt + schema tests for new-identity-habits. The route-level
 * test mocks callClaude; this file pins the prompt composition + the
 * Zod re-validation that the route relies on as a belt-and-suspenders
 * pass on Anthropic's tool input.
 */
import { describe, expect, it } from "vitest";

import {
  habitSuggestionSchema,
  newIdentityHabitsResponseSchema,
  newIdentityHabitsSystemPrompt,
  newIdentityHabitsUserPrompt,
  SUGGEST_HABITS_TOOL,
} from "./new-identity-habits";

describe("newIdentityHabitsSystemPrompt", () => {
  it("defaults coaching tone to 'balanced' when profile is null", () => {
    expect(newIdentityHabitsSystemPrompt(null)).toContain("Coaching tone: balanced");
  });

  it("uses the profile's coachingTone when present", () => {
    const out = newIdentityHabitsSystemPrompt({ coachingTone: "warm", coachingNote: null });
    expect(out).toContain("Coaching tone: warm");
  });

  it("appends the coachingNote on its own line when present", () => {
    const out = newIdentityHabitsSystemPrompt({
      coachingTone: "balanced",
      coachingNote: "prefers blunt language",
    });
    expect(out).toContain("Note about this person: prefers blunt language");
  });

  it("omits the note line when coachingNote is null/empty/whitespace", () => {
    expect(
      newIdentityHabitsSystemPrompt({ coachingTone: "balanced", coachingNote: null }),
    ).not.toContain("Note about this person");
    expect(
      newIdentityHabitsSystemPrompt({ coachingTone: "balanced", coachingNote: "   " }),
    ).not.toContain("Note about this person");
  });

  it("instructs Claude to invoke the suggest_habits tool only", () => {
    const out = newIdentityHabitsSystemPrompt(null);
    expect(out).toContain("invoking the suggest_habits tool");
  });
});

describe("newIdentityHabitsUserPrompt", () => {
  it("opens with the requested identity name (quoted) so it can't be confused with prose", () => {
    const out = newIdentityHabitsUserPrompt({
      identityName: "Someone who reads",
      existingIdentityNames: [],
      existingHabitNames: [],
    });
    expect(out).toContain('The person wants to become: "Someone who reads"');
  });

  it("lists existing identities when present so Claude can avoid double-counting", () => {
    const out = newIdentityHabitsUserPrompt({
      identityName: "The student",
      existingIdentityNames: ["The person who moves", "Someone who cooks"],
      existingHabitNames: [],
    });
    expect(out).toContain("- The person who moves");
    expect(out).toContain("- Someone who cooks");
  });

  it("omits the existing-identities block entirely when the list is empty", () => {
    const out = newIdentityHabitsUserPrompt({
      identityName: "The student",
      existingIdentityNames: [],
      existingHabitNames: [],
    });
    expect(out).not.toContain("They already cultivate");
  });

  it("lists existing habit names so Claude doesn't re-propose what's already covered", () => {
    const out = newIdentityHabitsUserPrompt({
      identityName: "The student",
      existingIdentityNames: [],
      existingHabitNames: ["Read 20 pages", "Journal at night"],
    });
    expect(out).toContain("- Read 20 pages");
    expect(out).toContain("- Journal at night");
  });

  it("includes narrative when provided", () => {
    const out = newIdentityHabitsUserPrompt({
      identityName: "The student",
      existingIdentityNames: [],
      existingHabitNames: [],
      narrative: "Reads at night before sleep.",
    });
    expect(out).toContain("Background on this person:");
    expect(out).toContain("Reads at night before sleep.");
  });

  it("ends with the explicit tool invocation cue", () => {
    const out = newIdentityHabitsUserPrompt({
      identityName: "The student",
      existingIdentityNames: [],
      existingHabitNames: [],
    });
    expect(out).toMatch(/Now invoke suggest_habits\.$/);
  });
});

describe("SUGGEST_HABITS_TOOL — schema", () => {
  it("declares the tool name expected by the route handler", () => {
    expect(SUGGEST_HABITS_TOOL.name).toBe("suggest_habits");
  });

  it("requires the habits array as the only top-level field", () => {
    expect(SUGGEST_HABITS_TOOL.input_schema.required).toEqual(["habits"]);
  });
});

describe("habitSuggestionSchema — invariants", () => {
  it("accepts a well-formed boolean habit", () => {
    const ok = habitSuggestionSchema.safeParse({
      name: "Morning walk",
      type: "boolean",
      unit: null,
      target: null,
      frequency: { type: "daily" },
      durationMinutes: 10,
      why: "Sun on skin.",
      howToStart: "Shoes by door. Out before coffee.",
      keepGoing: "Keep the walk fast and short.",
    });
    expect(ok.success).toBe(true);
  });

  it("accepts a boolean habit that omits unit + target entirely (matches Claude's tool output)", () => {
    // Reproduces the exact shape Claude returned in production for a
    // boolean habit — the JSON Schema doesn't require unit + target, so
    // Claude omits them rather than emitting null. Our schema must accept
    // the omission; otherwise every well-formed boolean rejects with
    // "expected string, received undefined" on a 26s roundtrip.
    const ok = habitSuggestionSchema.safeParse({
      name: "Daily check-in with partner",
      type: "boolean",
      frequency: { type: "daily" },
      durationMinutes: 10,
      why: "Consistency beats intensity.",
      howToStart: "Phones face-down after dinner; ask one genuine question.",
      keepGoing: "Rotate through a small question deck so it stays fresh.",
    });
    expect(ok.success).toBe(true);
  });

  it("accepts a well-formed quantitative habit", () => {
    const ok = habitSuggestionSchema.safeParse({
      name: "Read 20 pages",
      type: "quantitative",
      unit: "pages",
      target: 20,
      frequency: { type: "weekdays" },
      why: "Compound knowledge.",
      howToStart: "Pages on bedside. Phone in another room.",
      keepGoing: "Track on paper, not screen.",
    });
    expect(ok.success).toBe(true);
  });

  it("rejects a quantitative habit missing unit + target (D-level invariant)", () => {
    const out = habitSuggestionSchema.safeParse({
      name: "Run",
      type: "quantitative",
      unit: null,
      target: null,
      frequency: { type: "daily" },
      why: "x",
      howToStart: "x",
      keepGoing: "x",
    });
    expect(out.success).toBe(false);
  });

  it("rejects an unknown frequency variant", () => {
    const out = habitSuggestionSchema.safeParse({
      name: "Run",
      type: "boolean",
      unit: null,
      target: null,
      frequency: { type: "yearly" },
      why: "x",
      howToStart: "x",
      keepGoing: "x",
    });
    expect(out.success).toBe(false);
  });

  it("requires custom_days to use ISO 1-7 (Mon=1..Sun=7), not 0-6", () => {
    const sundayZero = habitSuggestionSchema.safeParse({
      name: "Run",
      type: "boolean",
      unit: null,
      target: null,
      frequency: { type: "custom_days", daysOfWeek: [0, 2, 4] },
      why: "x",
      howToStart: "x",
      keepGoing: "x",
    });
    expect(sundayZero.success).toBe(false);
  });
});

describe("newIdentityHabitsResponseSchema", () => {
  it("rejects an empty habits array", () => {
    expect(newIdentityHabitsResponseSchema.safeParse({ habits: [] }).success).toBe(false);
  });

  it("rejects more than 10 habits", () => {
    const one = {
      name: "x",
      type: "boolean" as const,
      unit: null,
      target: null,
      frequency: { type: "daily" as const },
      why: "x",
      howToStart: "x",
      keepGoing: "x",
    };
    const out = newIdentityHabitsResponseSchema.safeParse({
      habits: Array.from({ length: 11 }, () => one),
    });
    expect(out.success).toBe(false);
  });
});
