import { describe, expect, it } from "vitest";

import { averageMetric, collectRecentMetric, latestMetricsRow } from "./vitals";
import type { MetricsMap } from "./mock";

const TZ = "America/New_York";
// Fixed "now" anchors every day-key calculation to the same calendar
// day in the user's tz, regardless of when CI runs.
const NOW = new Date("2026-04-20T17:00:00.000Z"); // 1pm ET

// Seven consecutive daily readings ending today (2026-04-20 ET).
const SAMPLE: MetricsMap = {
  "2026-04-14": { hrv: 50, sources: { hrv: "whoop" } },
  "2026-04-15": { hrv: 52, sources: { hrv: "whoop" } },
  "2026-04-16": { hrv: 48, sources: { hrv: "whoop" } },
  "2026-04-17": { hrv: 55, sources: { hrv: "whoop" } },
  "2026-04-18": { hrv: 60, sources: { hrv: "whoop" } },
  "2026-04-19": { hrv: 58, sources: { hrv: "whoop" } },
  "2026-04-20": { hrv: 62, sleepHours: 7.5, sources: { hrv: "whoop", sleepHours: "oura" } },
};

describe("collectRecentMetric", () => {
  it("returns the last 7 days chronologically", () => {
    const values = collectRecentMetric(SAMPLE, "hrv", TZ, 7, NOW);
    expect(values).toEqual([50, 52, 48, 55, 60, 58, 62]);
  });

  it("skips days with no reading for the metric", () => {
    const sparse: MetricsMap = {
      "2026-04-18": { hrv: 60, sources: { hrv: "whoop" } },
      "2026-04-20": { hrv: 62, sources: { hrv: "whoop" } },
    };
    const values = collectRecentMetric(sparse, "hrv", TZ, 7, NOW);
    expect(values).toEqual([60, 62]);
  });

  it("returns an empty array when no days match", () => {
    const values = collectRecentMetric({}, "hrv", TZ, 7, NOW);
    expect(values).toEqual([]);
  });
});

describe("averageMetric", () => {
  it("averages the last 7 days including today by default", () => {
    const avg = averageMetric(SAMPLE, "hrv", TZ, 7, false, NOW);
    expect(avg).toBeCloseTo((50 + 52 + 48 + 55 + 60 + 58 + 62) / 7, 5);
  });

  it("excludes today when excludeToday=true", () => {
    const avg = averageMetric(SAMPLE, "hrv", TZ, 7, true, NOW);
    // 7 days ending yesterday (2026-04-19): picks 14..19 (6 rows we have)
    expect(avg).toBeCloseTo((50 + 52 + 48 + 55 + 60 + 58) / 6, 5);
  });

  it("returns null when no days in the window have data", () => {
    expect(averageMetric({}, "hrv", TZ, 7, false, NOW)).toBeNull();
  });
});

describe("latestMetricsRow", () => {
  it("returns today's row with label 'today' when today has data", () => {
    const { row, label } = latestMetricsRow(SAMPLE, TZ, NOW);
    expect(label).toBe("today");
    expect(row?.hrv).toBe(62);
  });

  it("falls back to yesterday when today is empty", () => {
    const withoutToday: MetricsMap = { ...SAMPLE };
    delete withoutToday["2026-04-20"];
    const { row, label } = latestMetricsRow(withoutToday, TZ, NOW);
    expect(label).toBe("yesterday");
    expect(row?.hrv).toBe(58);
  });

  it("returns null/null when neither today nor yesterday has data", () => {
    const sparse: MetricsMap = {
      "2026-04-15": { hrv: 50, sources: { hrv: "whoop" } },
    };
    const { row, label } = latestMetricsRow(sparse, TZ, NOW);
    expect(row).toBeNull();
    expect(label).toBeNull();
  });

  it("treats a row with only a sources object as empty", () => {
    const ghostRow: MetricsMap = {
      "2026-04-20": { sources: {} },
    };
    const { row, label } = latestMetricsRow(ghostRow, TZ, NOW);
    expect(row).toBeNull();
    expect(label).toBeNull();
  });
});
