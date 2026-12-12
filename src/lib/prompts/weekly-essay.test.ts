import { describe, expect, it } from "vitest";

import { WEEKLY_ESSAY_SYSTEM_PROMPT, buildWeeklyEssayUserPrompt } from "./weekly-essay";
import type { WeekSnapshot } from "@/lib/claude/context";

const BASE_SNAPSHOT: WeekSnapshot = {
  weekKey: "2026-04-13",
  habits: [
    {
      name: "Read 20 pages",
      freq: "Daily",
      scheduled: 7,
      completions: 5,
      skipped: 2,
      pct: 71,
      topSkip: "no_time",
    },
  ],
  reviews: [
    {
      dateKey: "2026-04-15",
      ts: new Date("2026-04-15T22:00:00Z"),
      didWell: "Morning walk before work.",
      fellShort: "Skipped reading on the plane.",
      tomorrow: "Reading on bedside, phone in kitchen.",
    },
  ],
  weeklyReview: {
    weekKey: "2026-04-13",
    ts: new Date("2026-04-19T21:00:00Z"),
    answers: {
      "What did I build this week?": "A morning walking routine.",
      "Where did I drift?": "",
    },
  },
  protocol: null,
  identities: ["reader", "runner"],
};

describe("WEEKLY_ESSAY_SYSTEM_PROMPT", () => {
  it("contains the prototype's voice guardrails verbatim", () => {
    expect(WEEKLY_ESSAY_SYSTEM_PROMPT).toContain(
      "thoughtful, literary coach writing a brief essay",
    );
    expect(WEEKLY_ESSAY_SYSTEM_PROMPT).toContain("Draw from the data and their own words both");
    expect(WEEKLY_ESSAY_SYSTEM_PROMPT).toContain(
      "Name patterns that the data alone or the words alone might miss",
    );
    expect(WEEKLY_ESSAY_SYSTEM_PROMPT).toContain("300-500 words");
    expect(WEEKLY_ESSAY_SYSTEM_PROMPT).toContain("No headers, no bullets, no lists");
    expect(WEEKLY_ESSAY_SYSTEM_PROMPT).toContain(
      "End with one crisp orientation for the week ahead",
    );
  });
});

describe("buildWeeklyEssayUserPrompt", () => {
  it("composes practice context, habits, reviews, and the weekly review in prototype order", () => {
    const out = buildWeeklyEssayUserPrompt({
      practiceContext: "PROFILE:\nName: Test",
      snapshot: BASE_SNAPSHOT,
      weekLabel: "Week of April 13",
    });
    // Sections show up in the prototype's order: context → week header →
    // Habits → Daily reviews → Weekly review → (protocol?) → "Now write".
    expect(out.indexOf("PROFILE:")).toBeLessThan(
      out.indexOf("THE WEEK IN QUESTION (Week of April 13):"),
    );
    expect(out.indexOf("THE WEEK IN QUESTION")).toBeLessThan(out.indexOf("Habits:"));
    expect(out.indexOf("Habits:")).toBeLessThan(out.indexOf("Daily reviews this week:"));
    expect(out.indexOf("Daily reviews this week:")).toBeLessThan(
      out.indexOf("Weekly review answers:"),
    );
    expect(out.indexOf("Weekly review answers:")).toBeLessThan(out.indexOf("Now write the essay."));
  });

  it("renders the habit tally with top-skip annotation when present", () => {
    const out = buildWeeklyEssayUserPrompt({
      practiceContext: "",
      snapshot: BASE_SNAPSHOT,
      weekLabel: "Week of April 13",
    });
    expect(out).toContain("- Read 20 pages (Daily): 5/7 · 71% · top skip reason: no_time");
  });

  it("omits empty weekly-review answers but keeps non-empty ones quoted", () => {
    const out = buildWeeklyEssayUserPrompt({
      practiceContext: "",
      snapshot: BASE_SNAPSHOT,
      weekLabel: "Week of April 13",
    });
    expect(out).toContain('"A morning walking routine."');
    // Empty-string answer should NOT appear as a question line with empty quote.
    expect(out).not.toContain('Where did I drift?\n  ""');
  });

  it("emits '(none)' when the week has no daily reviews", () => {
    const out = buildWeeklyEssayUserPrompt({
      practiceContext: "",
      snapshot: { ...BASE_SNAPSHOT, reviews: [] },
      weekLabel: "Week of April 13",
    });
    expect(out).toContain("Daily reviews this week:\n(none)");
  });

  it("emits '(no weekly review yet)' when weeklyReview is null", () => {
    const out = buildWeeklyEssayUserPrompt({
      practiceContext: "",
      snapshot: { ...BASE_SNAPSHOT, weeklyReview: null },
      weekLabel: "Week of April 13",
    });
    expect(out).toContain("(no weekly review yet)");
    expect(out).not.toContain("Weekly review answers:");
  });

  it("includes an Active protocol line when a protocol is live", () => {
    const out = buildWeeklyEssayUserPrompt({
      practiceContext: "",
      snapshot: {
        ...BASE_SNAPSHOT,
        protocol: {
          title: "28-day movement reset",
          status: { dayNum: 4, phase: null },
        },
      },
      weekLabel: "Week of April 13",
    });
    expect(out).toContain("Active protocol: 28-day movement reset");
  });

  it("ends with 'Now write the essay.'", () => {
    const out = buildWeeklyEssayUserPrompt({
      practiceContext: "",
      snapshot: BASE_SNAPSHOT,
      weekLabel: "Week of April 13",
    });
    expect(out.trim().endsWith("Now write the essay.")).toBe(true);
  });
});
