/*
 * Health-integration constants — ported verbatim from
 * the original prototype §HEALTH INTEGRATIONS.
 *
 * Three mock providers with overlapping metric coverage. Real adapters in
 * Phase 11b/c (Oura, Whoop) replace `mockSyncProvider` with live API fetches
 * but still normalize to the same `NormalizedMetric` shape.
 *
 * Priority order per metric decides which provider "wins" on a day when
 * more than one is connected — the first provider in the array takes
 * precedence. This is what lets the user connect both Whoop and Oura
 * without the UI flipping values every other day.
 */

export type HealthProviderId = "whoop" | "oura" | "apple";

export type NormalizedMetricKey =
  | "sleepHours"
  | "sleepScore"
  | "hrv"
  | "rhr"
  | "recoveryScore"
  | "strain"
  | "readiness"
  | "steps";

export interface HealthProviderDef {
  id: HealthProviderId;
  name: string;
  blurb: string;
  metrics: readonly NormalizedMetricKey[];
}

export const HEALTH_PROVIDERS: readonly HealthProviderDef[] = [
  {
    id: "whoop",
    name: "Whoop",
    blurb: "recovery, strain, HRV",
    metrics: ["sleepHours", "sleepScore", "hrv", "rhr", "recoveryScore", "strain"],
  },
  {
    id: "oura",
    name: "Oura",
    blurb: "sleep, readiness, temperature",
    metrics: ["sleepHours", "sleepScore", "hrv", "rhr", "readiness"],
  },
  {
    id: "apple",
    name: "Apple Health",
    blurb: "activity, heart, steps",
    metrics: ["sleepHours", "hrv", "rhr", "steps"],
  },
] as const;

export const HEALTH_PROVIDER_IDS: readonly HealthProviderId[] = HEALTH_PROVIDERS.map((p) => p.id);

/** Unit + range metadata for rendering. `good`/`poor` are boolean predicates. */
export interface MetricDef {
  label: string;
  unit: string;
  good?: (v: number) => boolean;
  poor?: (v: number) => boolean;
  /** When true, lower values are better (e.g. RHR). */
  inverted?: boolean;
}

export const HEALTH_METRIC_DEFS: Record<NormalizedMetricKey, MetricDef> = {
  sleepHours: { label: "Sleep", unit: "h", good: (v) => v >= 7.5, poor: (v) => v < 6 },
  sleepScore: { label: "Sleep score", unit: "", good: (v) => v >= 80, poor: (v) => v < 60 },
  hrv: { label: "HRV", unit: "ms", good: (v) => v >= 60, poor: (v) => v < 35 },
  rhr: {
    label: "RHR",
    unit: "bpm",
    good: (v) => v <= 55,
    poor: (v) => v > 68,
    inverted: true,
  },
  recoveryScore: { label: "Recovery", unit: "%", good: (v) => v >= 67, poor: (v) => v < 34 },
  strain: { label: "Strain", unit: "" }, // neutral — context-dependent
  steps: { label: "Steps", unit: "", good: (v) => v >= 8000, poor: (v) => v < 3000 },
  readiness: { label: "Readiness", unit: "%", good: (v) => v >= 75, poor: (v) => v < 50 },
};

/**
 * Per-metric priority when multiple providers cover the same day. The
 * first provider in the list wins for that metric. Any provider NOT in
 * the list still contributes if no higher-priority provider is connected.
 */
export const HEALTH_METRIC_PRIORITY: Record<NormalizedMetricKey, readonly HealthProviderId[]> = {
  sleepHours: ["oura", "whoop", "apple"],
  sleepScore: ["oura", "whoop", "apple"],
  hrv: ["whoop", "oura", "apple"],
  rhr: ["whoop", "oura", "apple"],
  recoveryScore: ["whoop", "oura", "apple"],
  strain: ["whoop", "oura", "apple"],
  readiness: ["oura", "whoop", "apple"],
  steps: ["apple", "oura", "whoop"],
};
