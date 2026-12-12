/*
 * Coach prompt composition tests. Pin the load-bearing editorial
 * voice + the structural invariants (practice context appears,
 * summary only appears when present) the route + cache-hit logic
 * depend on.
 */
import { describe, expect, it } from "vitest";

import { COACH_BASE_SYSTEM_PROMPT, buildCoachSystemPrompt } from "./coach";

describe("COACH_BASE_SYSTEM_PROMPT — voice", () => {
  it("frames the coach as informed (full awareness of practice)", () => {
    expect(COACH_BASE_SYSTEM_PROMPT).toContain("full awareness of this person's practice");
  });

  it("names the two reference traditions (habit science + stoic practicality)", () => {
    expect(COACH_BASE_SYSTEM_PROMPT).toContain("habit science (Clear, Fogg, Duhigg)");
    expect(COACH_BASE_SYSTEM_PROMPT).toContain(
      "stoic practicality (Marcus Aurelius, Seneca, Epictetus)",
    );
  });

  it("locks the register: direct, honest, caring but not soft", () => {
    expect(COACH_BASE_SYSTEM_PROMPT).toContain("direct, honest, caring but not soft");
    expect(COACH_BASE_SYSTEM_PROMPT).toContain("No fluff, no guilt, no generic advice");
  });

  it("locks the output shape: diagnose first, one specific thing", () => {
    expect(COACH_BASE_SYSTEM_PROMPT).toContain(
      "Diagnose first, then give one specific thing to do",
    );
  });

  it("locks the length: 3-6 sentences", () => {
    expect(COACH_BASE_SYSTEM_PROMPT).toContain("3-6 sentences");
  });

  it("licenses epistemic humility (say so when context is insufficient)", () => {
    expect(COACH_BASE_SYSTEM_PROMPT).toContain(
      "If you don't have enough context to answer, say so",
    );
  });
});

describe("buildCoachSystemPrompt — composition", () => {
  it("places the stable prefix BEFORE the practice context (so cache prefix matches across turns)", () => {
    const out = buildCoachSystemPrompt({
      practiceContext: "PROFILE\nname: Anya\n\nIDENTITIES\n- writer (2 habits)",
    });
    const baseIdx = out.indexOf(COACH_BASE_SYSTEM_PROMPT);
    const ctxIdx = out.indexOf("PROFILE");
    expect(baseIdx).toBeGreaterThanOrEqual(0);
    expect(ctxIdx).toBeGreaterThan(baseIdx);
  });

  it("starts with the stable prefix verbatim (cache-key invariant)", () => {
    // Anthropic prompt cache matches the longest prefix. If even the
    // first character changes, no cache hit. Pin starts-with so a
    // refactor that prepends anything (e.g., a date stamp) trips this.
    const out = buildCoachSystemPrompt({ practiceContext: "x" });
    expect(out.startsWith(COACH_BASE_SYSTEM_PROMPT)).toBe(true);
  });

  it("appends the conversation summary when present", () => {
    const out = buildCoachSystemPrompt({
      practiceContext: "PROFILE\nname: Anya",
      summary: "She gets stuck on day 3 of new habits.",
    });
    expect(out).toContain("Earlier in this conversation:");
    expect(out).toContain("She gets stuck on day 3 of new habits.");
  });

  it("places summary AFTER the practice context (so practice section also benefits from cache)", () => {
    const out = buildCoachSystemPrompt({
      practiceContext: "PROFILE\nname: Anya",
      summary: "She gets stuck on day 3.",
    });
    const ctxIdx = out.indexOf("PROFILE");
    const summaryIdx = out.indexOf("Earlier in this conversation:");
    expect(summaryIdx).toBeGreaterThan(ctxIdx);
  });

  it("omits the summary block entirely when summary is null/undefined/empty/whitespace", () => {
    for (const summary of [null, undefined, "", "   "]) {
      const out = buildCoachSystemPrompt({
        practiceContext: "x",
        summary,
      });
      expect(out).not.toContain("Earlier in this conversation:");
    }
  });
});
