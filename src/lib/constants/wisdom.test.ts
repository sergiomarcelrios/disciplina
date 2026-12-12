import { describe, expect, it } from "vitest";

import {
  WISDOM_LIBRARY,
  dailyWisdomIndex,
  deriveSituation,
  pickWisdom,
  type WisdomSituation,
} from "./wisdom";

describe("WISDOM_LIBRARY", () => {
  it("preserves the prototype pools (pinned by content)", () => {
    // Snapshot-style assertions. If the prototype's wording changes, these
    // must change too — deliberate, not silent.
    expect(WISDOM_LIBRARY.beginning[0]).toEqual({
      text: "The journey of a thousand miles begins beneath one's feet.",
      source: "Lao Tzu",
    });
    expect(WISDOM_LIBRARY.consistent[0].source).toBe("Jocko Willink");
    expect(WISDOM_LIBRARY.struggling[0].source).toBe("James Clear");
    expect(WISDOM_LIBRARY.restart[0].source).toBe("Seneca");
    expect(WISDOM_LIBRARY.default).toHaveLength(2);
    expect(WISDOM_LIBRARY.default.map((w) => w.source)).toEqual(["Seneca", "Marcus Aurelius"]);
  });

  it("covers every WisdomSituation key with a non-empty pool", () => {
    const keys: WisdomSituation[] = ["beginning", "consistent", "struggling", "restart", "default"];
    for (const k of keys) {
      expect(WISDOM_LIBRARY[k].length).toBeGreaterThan(0);
    }
  });
});

describe("deriveSituation", () => {
  it("returns 'beginning' when there are no active habits, regardless of consistency", () => {
    expect(deriveSituation({ activeHabitCount: 0, avg7dConsistency: 100 })).toBe("beginning");
    expect(deriveSituation({ activeHabitCount: 0, avg7dConsistency: 0 })).toBe("beginning");
  });

  it("returns 'consistent' at or above the 75% threshold", () => {
    expect(deriveSituation({ activeHabitCount: 3, avg7dConsistency: 75 })).toBe("consistent");
    expect(deriveSituation({ activeHabitCount: 3, avg7dConsistency: 91 })).toBe("consistent");
  });

  it("returns 'struggling' strictly below 40%", () => {
    expect(deriveSituation({ activeHabitCount: 2, avg7dConsistency: 39.9 })).toBe("struggling");
    expect(deriveSituation({ activeHabitCount: 2, avg7dConsistency: 0 })).toBe("struggling");
  });

  it("returns 'default' in the 40–74% band", () => {
    expect(deriveSituation({ activeHabitCount: 1, avg7dConsistency: 40 })).toBe("default");
    expect(deriveSituation({ activeHabitCount: 1, avg7dConsistency: 50 })).toBe("default");
    expect(deriveSituation({ activeHabitCount: 1, avg7dConsistency: 74 })).toBe("default");
  });
});

describe("pickWisdom", () => {
  it("returns the only entry from single-element pools, regardless of index", () => {
    expect(pickWisdom("beginning", 0)).toBe(WISDOM_LIBRARY.beginning[0]);
    expect(pickWisdom("beginning", 42)).toBe(WISDOM_LIBRARY.beginning[0]);
    expect(pickWisdom("consistent", 17)).toBe(WISDOM_LIBRARY.consistent[0]);
  });

  it("cycles through the 'default' pool by index", () => {
    expect(pickWisdom("default", 0)).toBe(WISDOM_LIBRARY.default[0]);
    expect(pickWisdom("default", 1)).toBe(WISDOM_LIBRARY.default[1]);
    expect(pickWisdom("default", 2)).toBe(WISDOM_LIBRARY.default[0]);
    expect(pickWisdom("default", 3)).toBe(WISDOM_LIBRARY.default[1]);
  });

  it("normalizes negative and non-finite indices to a positive modulo", () => {
    expect(pickWisdom("default", -1)).toBe(WISDOM_LIBRARY.default[1]);
    expect(pickWisdom("default", Number.NaN)).toBe(WISDOM_LIBRARY.default[0]);
    expect(pickWisdom("default", Number.POSITIVE_INFINITY)).toBe(WISDOM_LIBRARY.default[0]);
  });

  it("defaults to the daily index when none is provided (stable within a day)", () => {
    // Two back-to-back calls must land on the same entry — the rotation is
    // bucketed per UTC day, so any two calls within the same millisecond land
    // on the same index, and any two within the same day land on the same
    // pool slot.
    const first = pickWisdom("default");
    const second = pickWisdom("default");
    expect(first).toBe(second);
  });
});

describe("dailyWisdomIndex", () => {
  it("increments once per UTC day", () => {
    const d1 = new Date("2026-04-19T10:00:00Z");
    const d2 = new Date("2026-04-19T23:59:59Z");
    const d3 = new Date("2026-04-20T00:00:00Z");
    expect(dailyWisdomIndex(d1)).toBe(dailyWisdomIndex(d2));
    expect(dailyWisdomIndex(d3)).toBe(dailyWisdomIndex(d1) + 1);
  });
});
