import { addDays, format } from "date-fns";

import {
  HEALTH_METRIC_PRIORITY,
  HEALTH_PROVIDERS,
  type HealthProviderId,
  type NormalizedMetricKey,
} from "@/lib/constants/health";

/*
 * Deterministic mock health data. The prototype's seeded-PRNG pattern is
 * preserved verbatim so a connect → disconnect → connect cycle for the
 * same provider produces identical metric values — the UI doesn't flicker
 * across sessions. When we replace mocks with real OAuth-backed adapters
 * in phase 11b/c, the normalized shape here stays; only the fetch source
 * changes.
 *
 * `seededRand` is the 32-bit FNV-1a hash feeding a Mulberry32 generator.
 * Not cryptographic — any PRNG that's deterministic, key-addressable, and
 * roughly uniform in [0,1) works. Kept tiny on purpose: the mock path is
 * pure side-effect-free TypeScript with no external deps.
 */

// ── Deterministic PRNG ──────────────────────────────────────────────────────

/** 32-bit FNV-1a hash of a string, unsigned. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic float in [0, 1) keyed by a string and an integer salt. */
export function seededRand(key: string, salt: number): number {
  // Mulberry32 — one state word. Good enough for visual mocks.
  let t = (fnv1a(`${key}|${salt}`) + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
}

// ── Metric generation (ported from prototype §HEALTH INTEGRATIONS) ──────────

function between(norm: number, min: number, max: number): number {
  return Math.round((min + norm * (max - min)) * 10) / 10;
}

function betweenInt(norm: number, min: number, max: number): number {
  return Math.round(min + norm * (max - min));
}

/**
 * Per-day "wellness" factor in (0, 1). Drives most metrics so a user's
 * Tuesday looks plausibly similar across sleep + HRV + recovery. A
 * small amount of previous-day leak simulates fatigue carryover.
 */
function computeDayWellness(dateKey: string): number {
  const [yy, mm, dd] = dateKey.split("-").map(Number) as [number, number, number];
  // date-fns doesn't add a ctor — Date is fine for weekday; UTC is
  // acceptable here because we only consume getDay() for bias shaping.
  const dayOfWeek = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
  const weekdayBias =
    dayOfWeek === 0 || dayOfWeek === 6 ? 0.08 : dayOfWeek >= 2 && dayOfWeek <= 4 ? -0.08 : 0;
  const noise = seededRand(dateKey, 7) * 0.6 - 0.3;
  const prev = format(addDays(new Date(Date.UTC(yy, mm - 1, dd)), -1), "yyyy-MM-dd");
  const prevNoise = seededRand(prev, 7) * 0.4 - 0.2;
  const w = 0.55 + weekdayBias + noise + prevNoise * 0.35;
  return Math.max(0.05, Math.min(0.95, w));
}

export type ProviderMetricRow = Partial<Record<NormalizedMetricKey, number>>;

export type ProviderMetrics = Record<string, ProviderMetricRow>;

/**
 * Generate `days` worth of mock metrics for `providerId`, keyed by
 * dateKey (YYYY-MM-DD in the user's tz). The reference date is the day
 * the provider was connected; we backfill N-1 days before it.
 */
export function generateMockProviderMetrics(
  providerId: HealthProviderId,
  todayKey: string,
  _tz: string,
  days = 14,
): ProviderMetrics {
  const provider = HEALTH_PROVIDERS.find((p) => p.id === providerId);
  if (!provider) return {};

  const [yy, mm, dd] = todayKey.split("-").map(Number) as [number, number, number];
  const today = new Date(Date.UTC(yy, mm - 1, dd));

  const out: ProviderMetrics = {};
  for (let i = 0; i < days; i++) {
    const day = addDays(today, -i);
    const dk = format(day, "yyyy-MM-dd");
    const seed = `${dk}_${providerId}`;
    const w = computeDayWellness(dk);
    const row: ProviderMetricRow = {};
    if (provider.metrics.includes("sleepHours")) {
      row.sleepHours = between(seededRand(seed, 1) * 0.5 + w * 0.5, 5.0, 9.0);
    }
    if (provider.metrics.includes("sleepScore")) {
      row.sleepScore = betweenInt(seededRand(seed, 2) * 0.3 + w * 0.7, 45, 98);
    }
    if (provider.metrics.includes("hrv")) {
      row.hrv = betweenInt(seededRand(seed, 3) * 0.3 + w * 0.7, 28, 85);
    }
    if (provider.metrics.includes("rhr")) {
      // Inverted — better wellness → lower RHR.
      row.rhr = betweenInt((1 - w) * 0.7 + seededRand(seed, 4) * 0.3, 48, 72);
    }
    if (provider.metrics.includes("recoveryScore")) {
      row.recoveryScore = betweenInt(seededRand(seed, 5) * 0.25 + w * 0.75, 20, 98);
    }
    if (provider.metrics.includes("strain")) {
      row.strain = between(seededRand(seed, 6), 6, 18);
    }
    if (provider.metrics.includes("readiness")) {
      row.readiness = betweenInt(seededRand(seed, 7) * 0.25 + w * 0.75, 30, 95);
    }
    if (provider.metrics.includes("steps")) {
      row.steps = betweenInt(seededRand(seed, 8) * 0.7 + w * 0.3, 1800, 14000);
    }
    out[dk] = row;
  }
  return out;
}

// ── Merge + strip (match prototype's dailyMetrics shape) ────────────────────

/** The shape DailyMetric.metrics serializes to — day-keyed by `dateKey`. */
export interface DayMetrics extends Partial<Record<NormalizedMetricKey, number>> {
  sources: Partial<Record<NormalizedMetricKey, HealthProviderId>>;
}

export type MetricsMap = Record<string, DayMetrics>;

/**
 * Fold a provider's incoming days into an existing map, respecting
 * per-metric priority (higher-priority provider wins when both claim the
 * same field). Returns a new map — inputs aren't mutated.
 */
export function mergeProviderMetrics(
  current: MetricsMap,
  providerId: HealthProviderId,
  incoming: ProviderMetrics,
): MetricsMap {
  const next: MetricsMap = { ...current };
  for (const [dk, row] of Object.entries(incoming)) {
    const existing = next[dk] ?? { sources: {} };
    const sources: Partial<Record<NormalizedMetricKey, HealthProviderId>> = {
      ...existing.sources,
    };
    const merged: DayMetrics = { ...existing, sources };
    for (const [rawKey, value] of Object.entries(row)) {
      const key = rawKey as NormalizedMetricKey;
      const priority = HEALTH_METRIC_PRIORITY[key] ?? [providerId];
      const currentSource = sources[key];
      const currentRank = currentSource ? priority.indexOf(currentSource) : 999;
      const incomingRank = priority.indexOf(providerId);
      // shouldWin: incoming is in the priority list AND either (a) there's no
      // current source, (b) current isn't in the list, or (c) incoming ranks
      // higher (lower index).
      const shouldWin = incomingRank !== -1 && (currentRank === -1 || incomingRank < currentRank);
      if (shouldWin || !(key in existing)) {
        merged[key] = value;
        sources[key] = providerId;
      }
    }
    next[dk] = merged;
  }
  return next;
}

/** Remove a provider's contributions from every day; drop days that end empty. */
export function stripProviderFromMetrics(
  current: MetricsMap,
  providerId: HealthProviderId,
): MetricsMap {
  const next: MetricsMap = {};
  for (const [dk, row] of Object.entries(current)) {
    const sources: Partial<Record<NormalizedMetricKey, HealthProviderId>> = {};
    const rebuilt: DayMetrics = { sources };
    for (const [rawKey, src] of Object.entries(row.sources ?? {})) {
      const key = rawKey as NormalizedMetricKey;
      if (src !== providerId) {
        const value = row[key];
        if (typeof value === "number") {
          rebuilt[key] = value;
          sources[key] = src as HealthProviderId;
        }
      }
    }
    if (Object.keys(sources).length > 0) next[dk] = rebuilt;
  }
  return next;
}
