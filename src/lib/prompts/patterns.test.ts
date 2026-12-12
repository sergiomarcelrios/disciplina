import { describe, expect, it } from "vitest";

import { PATTERNS_SYSTEM_PROMPT, buildPatternsUserPrompt } from "./patterns";

describe("PATTERNS_SYSTEM_PROMPT", () => {
  it("instructs Claude to use the tool and preserves the editorial register", () => {
    expect(PATTERNS_SYSTEM_PROMPT).toContain("care and literary attention");
    expect(PATTERNS_SYSTEM_PROMPT).toContain("use their actual language");
    expect(PATTERNS_SYSTEM_PROMPT).toContain("synthesize_patterns");
    expect(PATTERNS_SYSTEM_PROMPT).toContain("do not respond with prose");
  });
});

describe("buildPatternsUserPrompt", () => {
  it("orders weeks most-recent first regardless of input order", () => {
    const out = buildPatternsUserPrompt([
      {
        weekKey: "2026-04-06",
        answers: { "What did I build?": "a habit of morning walks" },
      },
      {
        weekKey: "2026-04-13",
        answers: { "What did I build?": "the reading habit stuck this week" },
      },
    ]);
    const firstWeekIdx = out.indexOf("Week of 2026-04-13");
    const secondWeekIdx = out.indexOf("Week of 2026-04-06");
    expect(firstWeekIdx).toBeGreaterThan(-1);
    expect(secondWeekIdx).toBeGreaterThan(firstWeekIdx);
  });

  it("skips weeks with only empty answers so the prompt carries signal only", () => {
    const out = buildPatternsUserPrompt([
      {
        weekKey: "2026-04-13",
        answers: { "What did I build?": "reading stuck" },
      },
      {
        weekKey: "2026-04-06",
        answers: { "What did I build?": "  ", "What drained me?": null },
      },
    ]);
    expect(out).toContain("2026-04-13");
    expect(out).not.toContain("2026-04-06");
  });

  it("falls back to a sentinel when every review is empty", () => {
    const out = buildPatternsUserPrompt([
      { weekKey: "2026-04-13", answers: { q: null } },
      { weekKey: "2026-04-06", answers: { q: "" } },
    ]);
    expect(out).toContain("(no weekly review content available)");
  });

  it("includes questions + answers in double-quoted form so Claude anchors to user words", () => {
    const out = buildPatternsUserPrompt([
      {
        weekKey: "2026-04-13",
        answers: { "What pattern is worth naming?": "Reading before phone > reading before bed" },
      },
    ]);
    expect(out).toContain("What pattern is worth naming?");
    expect(out).toContain('"Reading before phone > reading before bed"');
    expect(out).toContain("Invoke synthesize_patterns with your findings.");
  });
});
