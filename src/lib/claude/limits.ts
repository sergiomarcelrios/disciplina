/*
 * Per-route + global-per-user rate limits for Claude calls (task 4.5).
 *
 * Two-layer policy:
 *   - Per-route windows (e.g. coach: 10/min, 100/day).
 *   - Global per-user daily cap of 200 calls — defense against any one
 *     user exhausting our Anthropic spend even if every individual route
 *     is within its limit.
 *
 * Implementation is a sliding-window log: each call records a timestamp;
 * on check we count timestamps in the window and compare to the max.
 * Handles the "burst across a window boundary" case that fixed windows
 * miss (20 calls in 1 second at 12:00:59 → 12:01:00 both look legal to a
 * per-minute fixed counter; a sliding window correctly flags the burst).
 *
 * The store is an injectable `RateLimitStore` interface. The default
 * export is an in-memory implementation — appropriate for dev and the
 * Session A smoke. Phase 5+ or a future perf pass swaps in Upstash
 * (Redis INCR + EXPIRE) without changing call-site code. The interface
 * is intentionally narrow: two methods, no leaky abstractions.
 */

import type { CallSite } from "./models";

// ── Config ─────────────────────────────────────────────────────────────

type WindowKey = "1m" | "1h" | "1d";

const WINDOW_MS: Record<WindowKey, number> = {
  "1m": 60 * 1000,
  "1h": 60 * 60 * 1000,
  "1d": 24 * 60 * 60 * 1000,
};

interface RouteLimit {
  window: WindowKey;
  max: number;
}

/**
 * Per-route limits per TASKS 4.5. Sites not listed rely only on the
 * global per-user daily cap — the task spec enumerates limits for the
 * sites where abuse is most likely or most costly.
 */
const PER_ROUTE_LIMITS: Partial<Record<CallSite, readonly RouteLimit[]>> = {
  coach: [
    { window: "1m", max: 10 },
    { window: "1d", max: 100 },
  ],
  sessionPlan: [
    { window: "1m", max: 2 },
    { window: "1d", max: 50 },
  ],
  // "synthesis-*: 1/min each" per TASKS 4.5 — applied to each tool-use
  // structured-output call site (D8's list of seven).
  onboardingSynthesis: [{ window: "1m", max: 1 }],
  newIdentityHabits: [{ window: "1m", max: 1 }],
  routineDesign: [{ window: "1m", max: 1 }],
  stackDesign: [{ window: "1m", max: 1 }],
  protocolDesign: [{ window: "1m", max: 1 }],
  weeklyEssay: [{ window: "1d", max: 2 }],
  patternSynthesis: [{ window: "1h", max: 1 }],
  // onboardingTurn, passage — rely on the global cap only.
};

const GLOBAL_DAILY_CAP = 200;

// ── Store interface ────────────────────────────────────────────────────

export interface RateLimitStore {
  /** Count entries for `key` within the trailing `windowMs`. Read-only. */
  count(key: string, windowMs: number, now: number): number;
  /** Append one entry at `now`. */
  record(key: string, now: number): void;
  /** Earliest entry for `key` within the trailing `windowMs`, or null. */
  oldestInWindow(key: string, windowMs: number, now: number): number | null;
  /** For tests: clear all state. */
  reset(): void;
}

/**
 * In-memory sliding-window-log. Not safe for multi-process deployments
 * (each Vercel function invocation gets its own process), so this is
 * correct for dev and single-process tests; swap to Upstash for prod.
 */
export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly logs = new Map<string, number[]>();

  count(key: string, windowMs: number, now: number): number {
    const cutoff = now - windowMs;
    return (this.logs.get(key) ?? []).filter((ts) => ts > cutoff).length;
  }

  record(key: string, now: number): void {
    const arr = this.logs.get(key) ?? [];
    arr.push(now);
    this.logs.set(key, arr);
  }

  oldestInWindow(key: string, windowMs: number, now: number): number | null {
    const cutoff = now - windowMs;
    const inWindow = (this.logs.get(key) ?? []).filter((ts) => ts > cutoff);
    return inWindow.length > 0 ? Math.min(...inWindow) : null;
  }

  reset(): void {
    this.logs.clear();
  }
}

/** Module-scoped default store. Tests can override via `setStore`. */
let store: RateLimitStore = new InMemoryRateLimitStore();

/** Swap the store implementation (Upstash, a test fake, etc). */
export function setStore(next: RateLimitStore): void {
  store = next;
}

/** Access for tests that want to clear state between cases. */
export function getStore(): RateLimitStore {
  return store;
}

// ── Public API ─────────────────────────────────────────────────────────

export type RateLimitResult =
  | { allowed: true }
  | {
      allowed: false;
      /** Which policy tripped: the specific site + window, or `"global"`. */
      scope: CallSite | "global";
      /** The configured ceiling for the failing window. */
      limit: number;
      /** The window length in ms (for `Retry-After` header math). */
      windowMs: number;
      /** Ms until the oldest offending call ages out of the window. */
      retryAfterMs: number;
    };

/**
 * Check whether the user is allowed to make a Claude call to `site`.
 *
 * Checks every applicable window (per-route limits + the global daily
 * cap) without incrementing. If all pass, records one hit per applicable
 * counter and returns `{ allowed: true }`. If any fails, returns the
 * failing policy with enough detail to set a correct `Retry-After`
 * response header.
 *
 * Mixing check + record here (rather than requiring callers to do two
 * steps) keeps the public surface tiny; the "phantom-hit on denied
 * calls" problem is avoided because we don't increment until every
 * limit has passed.
 */
export function checkRateLimit(
  userId: string,
  site: CallSite,
  now: number = Date.now(),
): RateLimitResult {
  const routeLimits = PER_ROUTE_LIMITS[site] ?? [];

  // Per-route checks.
  for (const limit of routeLimits) {
    const windowMs = WINDOW_MS[limit.window];
    const key = `${userId}:${site}:${limit.window}`;
    if (store.count(key, windowMs, now) >= limit.max) {
      const oldest = store.oldestInWindow(key, windowMs, now) ?? now;
      return {
        allowed: false,
        scope: site,
        limit: limit.max,
        windowMs,
        retryAfterMs: oldest + windowMs - now,
      };
    }
  }

  // Global per-user daily cap — covers sites without per-route limits
  // and layers on top of sites that have them.
  const globalKey = `${userId}:*:1d`;
  const globalWindow = WINDOW_MS["1d"];
  if (store.count(globalKey, globalWindow, now) >= GLOBAL_DAILY_CAP) {
    const oldest = store.oldestInWindow(globalKey, globalWindow, now) ?? now;
    return {
      allowed: false,
      scope: "global",
      limit: GLOBAL_DAILY_CAP,
      windowMs: globalWindow,
      retryAfterMs: oldest + globalWindow - now,
    };
  }

  // All checks passed — record one hit per applicable counter.
  for (const limit of routeLimits) {
    store.record(`${userId}:${site}:${limit.window}`, now);
  }
  store.record(globalKey, now);

  return { allowed: true };
}
