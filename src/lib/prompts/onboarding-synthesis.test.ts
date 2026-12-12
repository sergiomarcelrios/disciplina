/*
 * Tool-spec + Zod alignment tests for synthesize_profile (task 5.8).
 * Mirrors the new-identity-habits test pattern: the JSON Schema we
 * send Anthropic and the Zod schema we re-validate on must agree on
 * what's required vs optional. Production failure mode for a mismatch
 * is a 400 on a 30+ second roundtrip — much cheaper to catch here.
 */
import { describe, expect, it } from "vitest";

import { SYNTHESIZE_PROFILE_TOOL, synthesizedProfileSchema } from "./onboarding-synthesis";

const VALID_HABIT = {
  name: "Morning page",
  type: "boolean" as const,
  frequency: { type: "daily" as const },
  durationMinutes: 10,
  why: "Externalize the noise so the day starts clean.",
  howToStart: "Notebook on the bedside, pen capped beside it.",
  keepGoing: "One page only — perfectionism is the trap.",
};

const VALID_IDENTITY = {
  name: "someone who writes every morning",
  origin: "She mentioned the journal she stopped opening when work got loud.",
  habits: [VALID_HABIT, VALID_HABIT],
};

const VALID_PROFILE = {
  name: "Anya",
  narrative:
    "Anya is rebuilding a writing practice that lapsed during a difficult quarter. She wants the morning to belong to her again.",
  coachingTone: "balanced" as const,
  coachingNote: "Responds best to specificity over encouragement.",
  commitmentHorizon: "month" as const,
  identities: [VALID_IDENTITY, VALID_IDENTITY],
};

describe("SYNTHESIZE_PROFILE_TOOL — schema declaration", () => {
  it("is named synthesize_profile", () => {
    expect(SYNTHESIZE_PROFILE_TOOL.name).toBe("synthesize_profile");
  });

  it("requires the six top-level profile fields", () => {
    expect(SYNTHESIZE_PROFILE_TOOL.input_schema.required).toEqual([
      "name",
      "narrative",
      "coachingTone",
      "coachingNote",
      "commitmentHorizon",
      "identities",
    ]);
  });
});

describe("synthesizedProfileSchema — happy path", () => {
  it("accepts a fully-formed profile with two identities", () => {
    const out = synthesizedProfileSchema.safeParse(VALID_PROFILE);
    expect(out.success).toBe(true);
  });

  it("accepts a habit with unit + target omitted (matches Anthropic's shape for boolean habits)", () => {
    // Same alignment-with-tool-spec invariant we pinned for
    // habitSuggestionSchema in 5.3 — the tool schema doesn't require
    // unit/target, so Claude omits them for boolean habits and our
    // Zod must accept the omission.
    const out = synthesizedProfileSchema.safeParse({
      ...VALID_PROFILE,
      identities: [
        {
          ...VALID_IDENTITY,
          habits: [
            {
              name: "Morning page",
              type: "boolean",
              frequency: { type: "daily" },
              why: "x",
              howToStart: "x",
              keepGoing: "x",
              // No unit, no target — Anthropic's tool-use output for
              // boolean habits looks exactly like this.
            },
          ],
        },
        VALID_IDENTITY,
      ],
    });
    expect(out.success).toBe(true);
  });
});

describe("synthesizedProfileSchema — invariants", () => {
  it("rejects a profile with fewer than 2 identities", () => {
    const out = synthesizedProfileSchema.safeParse({
      ...VALID_PROFILE,
      identities: [VALID_IDENTITY],
    });
    expect(out.success).toBe(false);
  });

  it("rejects a profile with more than 4 identities", () => {
    const out = synthesizedProfileSchema.safeParse({
      ...VALID_PROFILE,
      identities: Array(5).fill(VALID_IDENTITY),
    });
    expect(out.success).toBe(false);
  });

  it("rejects an unknown coachingTone (the prototype's free-form 'warm' is not allowed)", () => {
    const out = synthesizedProfileSchema.safeParse({
      ...VALID_PROFILE,
      coachingTone: "warm",
    });
    expect(out.success).toBe(false);
  });

  it("rejects an unknown commitmentHorizon", () => {
    const out = synthesizedProfileSchema.safeParse({
      ...VALID_PROFILE,
      commitmentHorizon: "season", // valid in prototype's free-form, not in our enum
    });
    expect(out.success).toBe(false);
  });

  it("rejects a quantitative habit missing unit + target (cross-field invariant)", () => {
    const out = synthesizedProfileSchema.safeParse({
      ...VALID_PROFILE,
      identities: [
        {
          ...VALID_IDENTITY,
          habits: [{ ...VALID_HABIT, type: "quantitative" }],
        },
        VALID_IDENTITY,
      ],
    });
    expect(out.success).toBe(false);
  });

  it("rejects custom_days using Sunday=0 numbering (prototype's old shape)", () => {
    const out = synthesizedProfileSchema.safeParse({
      ...VALID_PROFILE,
      identities: [
        {
          ...VALID_IDENTITY,
          habits: [
            {
              ...VALID_HABIT,
              frequency: { type: "custom_days", daysOfWeek: [0, 2, 4] },
            },
          ],
        },
        VALID_IDENTITY,
      ],
    });
    expect(out.success).toBe(false);
  });
});
