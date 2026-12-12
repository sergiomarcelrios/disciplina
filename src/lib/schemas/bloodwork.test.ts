import { describe, expect, it } from "vitest";

import { createBloodworkSchema } from "./bloodwork";

describe("createBloodworkSchema", () => {
  it("accepts a valid entry with a partial biomarker set", () => {
    const parsed = createBloodworkSchema.safeParse({
      drawnAt: "2026-04-20",
      values: { vit_d: 48, ferritin: 80 },
      notes: "first draw",
    });
    expect(parsed.success).toBe(true);
  });

  it("coerces numeric strings to numbers in values", () => {
    const parsed = createBloodworkSchema.safeParse({
      drawnAt: "2026-04-20",
      values: { vit_d: "48" },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.values.vit_d).toBe(48);
  });

  it("rejects an unknown biomarker key", () => {
    const parsed = createBloodworkSchema.safeParse({
      drawnAt: "2026-04-20",
      values: { made_up_marker: 10 },
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects malformed drawnAt", () => {
    const parsed = createBloodworkSchema.safeParse({
      drawnAt: "April 20, 2026",
      values: { vit_d: 48 },
    });
    expect(parsed.success).toBe(false);
  });

  it("allows empty values + defaults notes to empty string", () => {
    const parsed = createBloodworkSchema.safeParse({
      drawnAt: "2026-04-20",
      values: {},
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.notes).toBe("");
  });
});
