import { describe, expect, it } from "vitest";

import { PASSAGE_SYSTEM_PROMPT, buildPassageUserPrompt } from "./passage";

describe("PASSAGE_SYSTEM_PROMPT", () => {
  it("matches the prototype voice verbatim", () => {
    // Hard-pinned to guard against editorial drift. If voice evolves,
    // change here deliberately in the same commit as the UI change.
    expect(PASSAGE_SYSTEM_PROMPT).toBe(
      "You are a wise, literary voice. Disciplined, not preachy. Respond with only the passage itself, no preamble.",
    );
  });
});

describe("buildPassageUserPrompt", () => {
  it("composes identities, habits, and situation byte-for-byte with the prototype", () => {
    const out = buildPassageUserPrompt({
      identities: ["reader", "runner"],
      activeHabits: ["read 20 pages", "run 3x/week"],
      situation: "default",
    });
    expect(out).toBe(
      [
        "Identities: reader; runner. Active habits: read 20 pages, run 3x/week. Situation: default.",
        "",
        "Offer a single short passage (2-4 sentences) from Stoic philosophy, habit science, or practical wisdom. End with — [Source].",
      ].join("\n"),
    );
  });

  it("handles an empty identities / habits user gracefully (beginning situation)", () => {
    const out = buildPassageUserPrompt({
      identities: [],
      activeHabits: [],
      situation: "beginning",
    });
    // Collapses to the "Identities: . Active habits: . Situation: beginning."
    // form that the prototype also produced — Claude reads this as an early-
    // onboarding user and responds accordingly.
    expect(out.startsWith("Identities: . Active habits: . Situation: beginning.")).toBe(true);
    expect(out).toContain("End with — [Source].");
  });

  it("joins identities with semicolons and habits with commas (prototype shape)", () => {
    const out = buildPassageUserPrompt({
      identities: ["a", "b", "c"],
      activeHabits: ["x", "y"],
      situation: "struggling",
    });
    expect(out).toContain("Identities: a; b; c.");
    expect(out).toContain("Active habits: x, y.");
  });

  it("echoes the struggling/consistent situation tags into the prompt", () => {
    expect(
      buildPassageUserPrompt({
        identities: ["r"],
        activeHabits: ["h"],
        situation: "consistent",
      }),
    ).toContain("Situation: consistent.");
    expect(
      buildPassageUserPrompt({
        identities: ["r"],
        activeHabits: ["h"],
        situation: "struggling",
      }),
    ).toContain("Situation: struggling.");
  });
});
