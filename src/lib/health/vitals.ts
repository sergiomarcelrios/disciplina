import { dateKeyFor, daysAgoIn } from "@/lib/helpers/dates";
import type { NormalizedMetricKey } from "@/lib/constants/health";
import type { MetricsMap } from "./mock";

/*
 * Vitals math — read-side helpers over a MetricsMap produced by the mock
 * generator or a real-adapter sync. Kept separate from `mock.ts` so the
 * real adapter path (phase 11b/c) can drop `mock.ts` entirely without
 * losing the display math.
 */

/**
 * The last `days` values (chronological, oldest → newest) for `metric`,
 * skipping days with no reading. Used to feed the sparkline.
 */
export function collectRecentMetric(
  metrics: MetricsMap,
  metric: NormalizedMetricKey,
  tz: string,
  days = 7,
  now: Date = new Date(),
): number[] {
  const out: number[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dk = dateKeyFor(daysAgoIn(i, tz, now), tz);
    const value = metrics[dk]?.[metric];
    if (typeof value === "number") out.push(value);
  }
  return out;
}

/**
 * Rolling-window mean for `metric`. Returns null when no days inside
 * the window have a reading — NEVER 0 for that case, since 0 is a
 * plausible value for some metrics and a null sentinel lets callers
 * render "—" instead of a misleading delta.
 */
export function averageMetric(
  metrics: MetricsMap,
  metric: NormalizedMetricKey,
  tz: string,
  days: number = 7,
  excludeToday: boolean = false,
  now: Date = new Date(),
): number | null {
  const start = excludeToday ? 1 : 0;
  const values: number[] = [];
  for (let i = start; i < start + days; i++) {
    const dk = dateKeyFor(daysAgoIn(i, tz, now), tz);
    const value = metrics[dk]?.[metric];
    if (typeof value === "number") values.push(value);
  }
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * The metrics row for "today" or, if today has nothing yet, yesterday.
 * Callers pair this with a refLabel to render "today · last 7 days" vs
 * "yesterday · last 7 days" accurately.
 */
export function latestMetricsRow(
  metrics: MetricsMap,
  tz: string,
  now: Date = new Date(),
): { row: MetricsMap[string] | null; label: "today" | "yesterday" | null } {
  const todayKey = dateKeyFor(now, tz);
  const todayRow = metrics[todayKey];
  if (todayRow && hasAnyMetric(todayRow)) return { row: todayRow, label: "today" };
  const yesterdayKey = dateKeyFor(daysAgoIn(1, tz, now), tz);
  const yesterdayRow = metrics[yesterdayKey];
  if (yesterdayRow && hasAnyMetric(yesterdayRow)) return { row: yesterdayRow, label: "yesterday" };
  return { row: null, label: null };
}

function hasAnyMetric(row: MetricsMap[string]): boolean {
  for (const k of Object.keys(row)) {
    if (k === "sources") continue;
    if (typeof row[k as NormalizedMetricKey] === "number") return true;
  }
  return false;
}
