/*
 * WISDOM_LIBRARY (task 6.6). Verbatim port of the prototype's wisdom pool
 * from the original prototype:87`. Reflection view renders one
 * passage from this library as the "default" when the user hasn't asked
 * Claude for a context-shaped passage (task 6.5).
 *
 * The pool is keyed by a situation tag derived from the user's active
 * habit count + 7-day consistency (see `deriveSituation`). Each pool is
 * an ordered list — `pickWisdom` cycles through entries by a daily index,
 * so the passage rotates day-to-day rather than on every render (stable
 * for SSR, no hydration drift).
 *
 * Editorial: the `restart` pool is preserved from the prototype even
 * though `deriveSituation` never returns it today. It's available for
 * future callers (e.g. a post-pause surface) without a constant edit.
 */

export interface Wisdom {
  readonly text: string;
  readonly source: string;
}

export type WisdomSituation = "beginning" | "consistent" | "struggling" | "restart" | "default";

export const WISDOM_LIBRARY: Readonly<Record<WisdomSituation, readonly Wisdom[]>> = {
  restart: [
    {
      text: "We suffer more in imagination than in reality. Begin again, small and quiet.",
      source: "Seneca",
    },
  ],
  consistent: [
    {
      text: "Discipline equals freedom. What you do daily becomes who you are.",
      source: "Jocko Willink",
    },
  ],
  struggling: [
    {
      text: "You do not rise to the level of your goals. You fall to the level of your systems.",
      source: "James Clear",
    },
  ],
  beginning: [
    {
      text: "The journey of a thousand miles begins beneath one's feet.",
      source: "Lao Tzu",
    },
  ],
  default: [
    {
      text: "It is not the man who has too little, but the man who craves more, that is poor.",
      source: "Seneca",
    },
    {
      text: "Waste no more time arguing what a good man should be. Be one.",
      source: "Marcus Aurelius",
    },
  ],
} as const;

export interface DeriveSituationInput {
  /** Count of non-paused habits the user currently has. */
  activeHabitCount: number;
  /**
   * Mean 7-day consistency percentage (0–100) across active habits. Callers
   * pass 0 when there are no active habits; `deriveSituation` short-circuits
   * to "beginning" before reading this value, so the sentinel is safe.
   */
  avg7dConsistency: number;
}

/**
 * Situation tag driving which wisdom pool to draw from. Thresholds match
 * the prototype's InsightsView branches exactly (the original prototype:2176`).
 *
 * Branches, in order:
 *   - No active habits             → "beginning"
 *   - Average 7d ≥ 75%             → "consistent"
 *   - Average 7d <  40%            → "struggling"
 *   - Otherwise                    → "default"
 *
 * `restart` is unreachable via this helper today — it's for future callers.
 */
export function deriveSituation(input: DeriveSituationInput): WisdomSituation {
  if (input.activeHabitCount === 0) return "beginning";
  if (input.avg7dConsistency >= 75) return "consistent";
  if (input.avg7dConsistency < 40) return "struggling";
  return "default";
}

/**
 * Millisecond-per-day bucket. Used as the default index for `pickWisdom`,
 * so the passage rotates once per UTC day and stays stable within the day
 * for both server and client renders.
 */
export function dailyWisdomIndex(now: Date = new Date()): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.floor(now.getTime() / MS_PER_DAY);
}

/**
 * Pick a wisdom entry from the pool for the given situation. The `index`
 * argument controls which entry (wraps modulo pool length) — defaults to
 * `dailyWisdomIndex()` so callers get a stable-per-day rotation without
 * needing to think about it.
 *
 * An unknown situation falls back to the "default" pool, matching the
 * prototype's `WISDOM_LIBRARY[situation] || WISDOM_LIBRARY.default`.
 */
export function pickWisdom(situation: WisdomSituation, index: number = dailyWisdomIndex()): Wisdom {
  const pool = WISDOM_LIBRARY[situation] ?? WISDOM_LIBRARY.default;
  // Normalize negative / non-finite indices before modulo.
  const safeIndex = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  return pool[safeIndex % pool.length];
}
