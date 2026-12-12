import { describe, expect, it } from "vitest";
import { FRICTION_OPTIONS, frictionLabel } from "./friction";

describe("FRICTION_OPTIONS", () => {
  it("has unique ids (no duplicates across options)", () => {
    const ids = FRICTION_OPTIONS.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every option has a non-empty label", () => {
    for (const o of FRICTION_OPTIONS) {
      expect(o.label.length).toBeGreaterThan(0);
    }
  });

  it("matches the prototype set (order is display order)", () => {
    expect(FRICTION_OPTIONS.map((o) => o.id)).toEqual([
      "forgot",
      "no_time",
      "low_energy",
      "resistance",
    ]);
  });
});

describe("frictionLabel", () => {
  it("returns the human label for a known id", () => {
    expect(frictionLabel("forgot")).toBe("Forgot");
    expect(frictionLabel("no_time")).toBe("No time");
    expect(frictionLabel("low_energy")).toBe("No energy");
    expect(frictionLabel("resistance")).toBe("Didn't want to");
  });

  it("returns null for null/undefined", () => {
    expect(frictionLabel(null)).toBeNull();
    expect(frictionLabel(undefined)).toBeNull();
  });

  it("returns null for an unknown id (handles drift defensively)", () => {
    expect(frictionLabel("not_a_real_reason")).toBeNull();
  });
});
