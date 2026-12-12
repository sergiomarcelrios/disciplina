import { describe, expect, it } from "vitest";

import { flatten, importStateSchema, protoDowToIso } from "./import";

describe("importStateSchema", () => {
  it("parses an empty state blob with all defaults", () => {
    const parsed = importStateSchema.safeParse({});
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.identities).toEqual([]);
      expect(parsed.data.habits).toEqual([]);
      expect(flatten(parsed.data.logs)).toEqual([]);
    }
  });

  it("accepts the map-keyed log shape and array shape equally", () => {
    const map = importStateSchema.parse({
      logs: {
        "h1_2026-04-20": { habitId: "h1", dateKey: "2026-04-20", completed: true },
      },
    });
    const arr = importStateSchema.parse({
      logs: [{ habitId: "h1", dateKey: "2026-04-20", completed: true }],
    });
    expect(flatten(map.logs).length).toBe(1);
    expect(flatten(arr.logs).length).toBe(1);
  });

  it("passes through unknown tail fields without failing", () => {
    const parsed = importStateSchema.safeParse({
      identities: [],
      habits: [],
      photos: [{ id: "p1", blob: "unknown" }],
      health: { providers: {}, dailyMetrics: {} },
      supplements: { whatever: true },
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects a malformed dateKey in a log", () => {
    const parsed = importStateSchema.safeParse({
      logs: [{ habitId: "h1", dateKey: "April 20", completed: true }],
    });
    expect(parsed.success).toBe(false);
  });

  it("normalizes a legacy 'binary' habit type input without throwing", () => {
    const parsed = importStateSchema.safeParse({
      habits: [
        {
          id: "h1",
          name: "Walk",
          type: "binary",
          frequency: { type: "daily" },
          identityIds: ["id1"],
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});

describe("protoDowToIso", () => {
  it("maps Sunday=0 → 7", () => {
    expect(protoDowToIso(0)).toBe(7);
  });
  it("passes 1..6 through", () => {
    expect(protoDowToIso(1)).toBe(1);
    expect(protoDowToIso(6)).toBe(6);
  });
  it("passes ISO Sun=7 through", () => {
    expect(protoDowToIso(7)).toBe(7);
  });
});

describe("flatten", () => {
  it("converts a record to its values", () => {
    expect(flatten({ a: 1, b: 2 })).toEqual([1, 2]);
  });
  it("passes arrays through unchanged", () => {
    expect(flatten([1, 2, 3])).toEqual([1, 2, 3]);
  });
});
