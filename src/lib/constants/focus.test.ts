import { describe, expect, it } from "vitest";

import {
  FOCUS_CATEGORIES,
  FOCUS_PRACTICES,
  HABIT_PREP_PRACTICE_IDS,
  getFocusPractice,
  habitPrepPractices,
  practiceTotalSeconds,
  practicesForCategory,
} from "./focus";

describe("FOCUS_PRACTICES catalog", () => {
  it("preserves the prototype's seven ids", () => {
    expect(FOCUS_PRACTICES.map((p) => p.id)).toEqual([
      "box_breath",
      "physiological_sigh",
      "four_seven_eight",
      "coherent",
      "body_scan",
      "nsdr_10",
      "pre_session_settle",
    ]);
  });

  it("box_breath totals 3 min = 180s (4+4+4+4 × 11)", () => {
    const practice = getFocusPractice("box_breath")!;
    expect(practiceTotalSeconds(practice)).toBe(176);
    // 176s ≈ 2m56s, rounds to "3 min" label — close enough to the shipped
    // durationLabel without the prototype needing exact arithmetic.
    expect(practice.durationLabel).toBe("3 min");
  });

  it("nsdr_10 declares 10 minutes as 600 totalSeconds", () => {
    const practice = getFocusPractice("nsdr_10")!;
    expect(practiceTotalSeconds(practice)).toBe(600);
  });

  it("every practice has a stable id, category, name, durationLabel", () => {
    for (const practice of FOCUS_PRACTICES) {
      expect(practice.id).toMatch(/^[a-z0-9_]+$/);
      expect(["breathing", "rest", "prep"]).toContain(practice.category);
      expect(practice.name.length).toBeGreaterThan(0);
      expect(practice.durationLabel).toMatch(/min/);
    }
  });
});

describe("FOCUS_CATEGORIES", () => {
  it("ships three categories in the prototype's order", () => {
    expect(FOCUS_CATEGORIES.map((c) => c.id)).toEqual(["breathing", "rest", "prep"]);
  });
});

describe("HABIT_PREP_PRACTICE_IDS", () => {
  it("matches the prototype's three-ID prep list", () => {
    expect(HABIT_PREP_PRACTICE_IDS).toEqual([
      "pre_session_settle",
      "physiological_sigh",
      "box_breath",
    ]);
  });

  it("habitPrepPractices() returns the three practices in order", () => {
    const practices = habitPrepPractices();
    expect(practices.map((p) => p.id)).toEqual([
      "pre_session_settle",
      "physiological_sigh",
      "box_breath",
    ]);
  });
});

describe("getFocusPractice", () => {
  it("returns undefined for unknown ids", () => {
    expect(getFocusPractice("unknown_id")).toBeUndefined();
  });

  it("returns the practice for a known id", () => {
    expect(getFocusPractice("coherent")?.name).toBe("Coherent breathing");
  });
});

describe("practicesForCategory", () => {
  it("filters by category id, preserving catalog order", () => {
    const breathing = practicesForCategory("breathing");
    expect(breathing.map((p) => p.id)).toEqual([
      "box_breath",
      "physiological_sigh",
      "four_seven_eight",
      "coherent",
    ]);
    const rest = practicesForCategory("rest");
    expect(rest.map((p) => p.id)).toEqual(["body_scan", "nsdr_10"]);
    const prep = practicesForCategory("prep");
    expect(prep.map((p) => p.id)).toEqual(["pre_session_settle"]);
  });
});
