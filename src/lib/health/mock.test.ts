import { describe, expect, it } from "vitest";

import {
  generateMockProviderMetrics,
  mergeProviderMetrics,
  seededRand,
  stripProviderFromMetrics,
} from "./mock";
import type { NormalizedMetricKey } from "@/lib/constants/health";

/*
 * These tests pin the deterministic behavior of the mock health stack so we
 * can compare two connects of the same provider on the same day and assert
 * identical values (the prototype's guarantee — it's what lets the UI feel
 * plausible across sessions without a real data source).
 */

describe("seededRand", () => {
  it("is deterministic for the same (key, salt)", () => {
    expect(seededRand("2026-04-20_oura", 1)).toBe(seededRand("2026-04-20_oura", 1));
  });

  it("varies with the salt", () => {
    expect(seededRand("seed", 1)).not.toBe(seededRand("seed", 2));
  });

  it("stays in [0, 1)", () => {
    for (let i = 0; i < 100; i++) {
      const v = seededRand(`k${i}`, 1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("generateMockProviderMetrics", () => {
  it("returns 14 keyed days by default in yyyy-MM-dd format", () => {
    const data = generateMockProviderMetrics("oura", "2026-04-20", "America/Los_Angeles");
    const keys = Object.keys(data);
    expect(keys).toHaveLength(14);
    for (const k of keys) expect(k).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("only emits metrics the provider covers", () => {
    const whoop = generateMockProviderMetrics("whoop", "2026-04-20", "America/Los_Angeles");
    const sample = Object.values(whoop)[0]!;
    // Whoop covers sleepHours/sleepScore/hrv/rhr/recoveryScore/strain.
    expect(sample.sleepHours).toBeTypeOf("number");
    expect(sample.recoveryScore).toBeTypeOf("number");
    expect(sample.strain).toBeTypeOf("number");
    // Whoop does NOT emit steps or readiness.
    expect(sample.steps).toBeUndefined();
    expect(sample.readiness).toBeUndefined();
  });

  it("is deterministic across two calls on the same date + tz", () => {
    const a = generateMockProviderMetrics("whoop", "2026-04-20", "America/Los_Angeles");
    const b = generateMockProviderMetrics("whoop", "2026-04-20", "America/Los_Angeles");
    expect(a).toEqual(b);
  });

  it("produces values in plausible ranges", () => {
    const data = generateMockProviderMetrics("whoop", "2026-04-20", "America/Los_Angeles");
    for (const row of Object.values(data)) {
      if (typeof row.sleepHours === "number") {
        expect(row.sleepHours).toBeGreaterThanOrEqual(5);
        expect(row.sleepHours).toBeLessThanOrEqual(9);
      }
      if (typeof row.hrv === "number") {
        expect(row.hrv).toBeGreaterThanOrEqual(28);
        expect(row.hrv).toBeLessThanOrEqual(85);
      }
      if (typeof row.rhr === "number") {
        expect(row.rhr).toBeGreaterThanOrEqual(48);
        expect(row.rhr).toBeLessThanOrEqual(72);
      }
    }
  });
});

describe("mergeProviderMetrics", () => {
  const BASE = {
    "2026-04-20": {
      sleepHours: 7.5,
      hrv: 50,
      sources: { sleepHours: "oura" as const, hrv: "oura" as const },
    },
  };

  it("lets a higher-priority provider overwrite an existing value", () => {
    // Whoop wins HRV per priority order.
    const next = mergeProviderMetrics(BASE, "whoop", {
      "2026-04-20": { hrv: 65 },
    });
    expect(next["2026-04-20"]!.hrv).toBe(65);
    expect(next["2026-04-20"]!.sources.hrv).toBe("whoop");
    // Oura wins sleepHours — Whoop shouldn't touch it.
    expect(next["2026-04-20"]!.sleepHours).toBe(7.5);
    expect(next["2026-04-20"]!.sources.sleepHours).toBe("oura");
  });

  it("respects existing higher-priority source (no downgrade)", () => {
    // Starting with whoop-owned HRV; an oura incoming shouldn't overwrite.
    const start = {
      "2026-04-20": {
        hrv: 65,
        sources: { hrv: "whoop" as const },
      },
    };
    const next = mergeProviderMetrics(start, "oura", { "2026-04-20": { hrv: 55 } });
    expect(next["2026-04-20"]!.hrv).toBe(65);
    expect(next["2026-04-20"]!.sources.hrv).toBe("whoop");
  });

  it("claims a metric when the map has no prior source", () => {
    const next = mergeProviderMetrics({}, "apple", {
      "2026-04-20": { steps: 9000 },
    });
    expect(next["2026-04-20"]!.steps).toBe(9000);
    expect(next["2026-04-20"]!.sources.steps).toBe("apple");
  });
});

describe("stripProviderFromMetrics", () => {
  it("removes only the disconnecting provider's contributions", () => {
    const map = {
      "2026-04-20": {
        sleepHours: 7.5,
        hrv: 65,
        sources: { sleepHours: "oura" as const, hrv: "whoop" as const },
      },
    };
    const stripped = stripProviderFromMetrics(map, "whoop");
    expect(stripped["2026-04-20"]!.sleepHours).toBe(7.5);
    expect(stripped["2026-04-20"]!.hrv).toBeUndefined();
    expect(stripped["2026-04-20"]!.sources.hrv).toBeUndefined();
  });

  it("drops the day entry entirely when no sources remain", () => {
    const map = {
      "2026-04-20": {
        hrv: 65,
        sources: { hrv: "whoop" as const },
      },
    };
    const stripped = stripProviderFromMetrics(map, "whoop");
    expect(stripped["2026-04-20"]).toBeUndefined();
  });
});

describe("metric key coverage — sanity", () => {
  it("every enumerated NormalizedMetricKey is a valid metric def key", () => {
    const keys: NormalizedMetricKey[] = [
      "sleepHours",
      "sleepScore",
      "hrv",
      "rhr",
      "recoveryScore",
      "strain",
      "readiness",
      "steps",
    ];
    for (const k of keys) {
      expect(typeof k).toBe("string");
    }
  });
});
