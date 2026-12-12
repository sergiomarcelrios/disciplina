import { describe, expect, it } from "vitest";

import { WITNESS_PRESETS, WITNESS_VIEW_FIELDS } from "@/lib/constants/witness";
import { projectPresetToView } from "./witness";

/*
 * Privacy rehearsal for P11e (task 9.7). These tests pin the
 * contract that a witness view — mock or real — exposes EXACTLY
 * the four allow-listed fields. When P11e lands the real human
 * witness, its own projector must pass the same tests.
 *
 * The tests work at the pure-function layer so they're fast and can
 * run in CI without a DB; the route-level privacy suite lives at
 * src/app/api/witness/view/route.test.ts.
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
  "voicePool",
  "currentSignal",
  "name",
  "handle",
] as const;

describe("projectPresetToView — privacy boundary", () => {
  it("returns EXACTLY the four allow-listed fields for every preset", () => {
    for (const preset of WITNESS_PRESETS) {
      const view = projectPresetToView(preset);
      const keys = Object.keys(view).sort();
      expect(keys).toEqual([...WITNESS_VIEW_FIELDS].sort());
    }
  });

  it("never exposes name, handle, voicePool, or currentSignal", () => {
    for (const preset of WITNESS_PRESETS) {
      const view = projectPresetToView(preset) as unknown as Record<string, unknown>;
      expect(view.name).toBeUndefined();
      expect(view.handle).toBeUndefined();
      expect(view.voicePool).toBeUndefined();
      expect(view.currentSignal).toBeUndefined();
    }
  });

  it("field types are the shapes the witness UI can safely render", () => {
    for (const preset of WITNESS_PRESETS) {
      const view = projectPresetToView(preset);
      expect(Array.isArray(view.identities)).toBe(true);
      for (const id of view.identities) expect(typeof id).toBe("string");
      expect(typeof view.consistency7d).toBe("number");
      expect(typeof view.reviewedToday).toBe("boolean");
      expect(typeof view.lastWeeklyReviewExists).toBe("boolean");
    }
  });

  it("does NOT leak any forbidden substring in the serialized response", () => {
    for (const preset of WITNESS_PRESETS) {
      const view = projectPresetToView(preset);
      const json = JSON.stringify(view);
      for (const forbidden of FORBIDDEN_STRINGS) {
        expect(json.includes(forbidden)).toBe(false);
      }
    }
  });
});

describe("WITNESS_VIEW_FIELDS — contract invariants", () => {
  it("contains exactly four entries", () => {
    expect(WITNESS_VIEW_FIELDS).toHaveLength(4);
  });

  it("matches the field names used in getWitnessView + UI", () => {
    expect(WITNESS_VIEW_FIELDS).toEqual([
      "identities",
      "consistency7d",
      "reviewedToday",
      "lastWeeklyReviewExists",
    ]);
  });
});
