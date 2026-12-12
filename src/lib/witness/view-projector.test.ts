import { describe, expect, it } from "vitest";

import { WITNESS_VIEW_FIELDS } from "@/lib/constants/witness";
import { projectConnectedUserToView } from "./view-projector";

/*
 * Privacy-boundary tests for the real-user witness view projector
 * (task 11e.3). Mirror the mock-preset privacy suite in
 * src/lib/db/witness.test.ts — both projectors must expose the same
 * four allow-listed fields and nothing else.
 */

const FORBIDDEN_STRINGS = [
  "habit",
  "Habit",
  "log",
  "Log",
  "bloodwork",
  "Bloodwork",
  "biomarker",
  "profile",
  "narrative",
  "coachingTone",
  "coachingNote",
  "email",
  "sleep",
  "steps",
  "hrv",
  "thumbnail",
] as const;

describe("projectConnectedUserToView", () => {
  it("returns EXACTLY the four allow-listed fields — no more, no less", () => {
    const view = projectConnectedUserToView({
      identityNames: ["a patient presence"],
      habitConsistency7dPcts: [75, 80],
      reviewedToday: true,
      lastWeeklyReviewExists: true,
    });
    const keys = Object.keys(view).sort();
    expect(keys).toEqual([...WITNESS_VIEW_FIELDS].sort());
  });

  it("averages the per-habit 7-day consistency scores", () => {
    const view = projectConnectedUserToView({
      identityNames: ["x"],
      habitConsistency7dPcts: [100, 50, 0],
      reviewedToday: false,
      lastWeeklyReviewExists: false,
    });
    // mean(100, 50, 0) = 50
    expect(view.consistency7d).toBe(50);
  });

  it("clamps out-of-range consistency values before averaging", () => {
    // A logic bug elsewhere could emit a negative or >100 value; the
    // projector is a last line of defense against it leaking into the
    // user-visible number.
    const view = projectConnectedUserToView({
      identityNames: ["x"],
      habitConsistency7dPcts: [-20, 150, 50],
      reviewedToday: false,
      lastWeeklyReviewExists: false,
    });
    // Clamped: [0, 100, 50], mean = 50
    expect(view.consistency7d).toBe(50);
  });

  it("returns 0 consistency when the user has no habits", () => {
    const view = projectConnectedUserToView({
      identityNames: [],
      habitConsistency7dPcts: [],
      reviewedToday: false,
      lastWeeklyReviewExists: false,
    });
    expect(view.consistency7d).toBe(0);
    expect(view.identities).toEqual([]);
  });

  it("serialized response contains no forbidden substrings even with habit-named identities", () => {
    // Identity names are user-chosen strings and can legitimately contain
    // literal "habit" — we DO surface identity names. The forbidden set
    // below excludes identity text; it's aimed at STRUCTURAL field names
    // like "habits", "habitLog", etc.
    const view = projectConnectedUserToView({
      identityNames: ["someone who keeps a habit of reading"],
      habitConsistency7dPcts: [80],
      reviewedToday: true,
      lastWeeklyReviewExists: false,
    });
    const structurallyForbidden = [
      "habitLog",
      "habitId",
      "bloodwork",
      "narrative",
      "coachingTone",
      "coachingNote",
      "thumbnailKey",
      "storageKey",
      "sleepHours",
    ];
    const json = JSON.stringify(view);
    for (const forbidden of structurallyForbidden) {
      expect(json.includes(forbidden)).toBe(false);
    }
    // Identity text is intentionally exposed — this is the point of
    // witness view. Only its name.
    expect(view.identities[0]).toContain("habit");
  });

  it("does not expose field names from the forbidden set on the object itself", () => {
    const view = projectConnectedUserToView({
      identityNames: [],
      habitConsistency7dPcts: [],
      reviewedToday: false,
      lastWeeklyReviewExists: false,
    }) as unknown as Record<string, unknown>;
    for (const forbidden of FORBIDDEN_STRINGS) {
      expect(view[forbidden]).toBeUndefined();
    }
  });
});
