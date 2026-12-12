/*
 * Context builders for Claude prompts (tasks 4.6 + 4.7).
 *
 * Ports three prototype functions — `buildPracticeContext`,
 * `buildWeekSnapshot`, and `healthNarrative` — to TypeScript helpers
 * that consume Prisma-loaded state. Each is split into:
 *
 *   - A pure composer (exported for golden-snapshot testing).
 *   - A DB loader that assembles the composer's state from Prisma.
 *   - A top-level wrapper that composes both.
 *
 * The composer lines match the prototype's prose output line-by-line
 * so a user's practice context (coach prompt), week snapshot (weekly
 * essay prompt), and health narrative read the same as the prototype
 * by byte — the "editorial voice" is in this exact shape, and we
 * don't want it to drift across the port.
 *
 * State types are defined in this module rather than importing from
 * `@prisma/client` because not every field the composers touch has
 * been populated yet — Phase 6 adds Review content, Phase 9 adds
 * Protocol writes, Phase 11b/c add health provider sync. The narrow
 * state types let us unit-test the composers now and extend the
 * loaders later without changing the composition code.
 */

import { consistency, frictionSummary } from "@/lib/helpers/consistency";
import { describeFrequency } from "@/lib/helpers/frequency";
import { dateKeyFor, daysAgoIn } from "@/lib/helpers/dates";
import { prisma } from "@/lib/db/prisma";
import { getFocusPractice } from "@/lib/constants/focus";
import type { Frequency } from "@/lib/schemas/habit";
import type { HabitForStats, LogLookup } from "@/lib/helpers/types";

// ── State types ─────────────────────────────────────────────────────────

export interface ProfileForContext {
  name: string | null;
  narrative: string | null;
  coachingTone: string | null;
  coachingNote: string | null;
  /** "week" | "month" | "season" | "year" | "unclear" (free-form in prototype). */
  commitmentHorizon: string | null;
  /** Null when onboarding isn't finished. Composer skips the PROFILE block. */
  completedAt: Date | null;
}

export interface IdentityForContext {
  id: string;
  name: string;
}

export interface HabitForContext extends HabitForStats {
  name: string;
  why: string | null;
  howToStart: string | null;
  /** Identity ids this habit is associated with (primary first). */
  identityIds: string[];
}

export interface LogForContext {
  habitId: string;
  dateKey: string;
  completed: boolean;
  quantity: number | null;
  frictionReason: string | null;
}

export interface ReviewForContext {
  dateKey: string;
  ts: Date;
  didWell: string | null;
  fellShort: string | null;
  tomorrow: string | null;
}

export interface WeeklyReviewForContext {
  weekKey: string;
  ts: Date;
  /** The prototype stores arbitrary `{ question: answer }` pairs. */
  answers: Record<string, string | null>;
}

export interface ProtocolForContext {
  title: string;
  durationDays: number;
  startedAt: Date;
  phases?: Array<{ name: string; startDay: number; endDay?: number }>;
}

export interface RoutineForContext {
  /** Prototype's `optimizeFor` array — e.g. ["energy", "calm"]. */
  optimizeFor: string[];
}

export interface HealthForContext {
  /** Provider ids connected (e.g. "oura", "whoop"). Absent = not connected. */
  providers: Record<string, { connected: boolean }>;
  /** dateKey → metrics object. */
  dailyMetrics: Record<string, HealthMetricsForContext>;
}

export interface HealthMetricsForContext {
  sleepHours?: number;
  hrv?: number;
  rhr?: number;
  recoveryScore?: number;
  readiness?: number;
  steps?: number;
}

export interface FocusSessionForContext {
  /** Stable id from FOCUS_PRACTICES — used to resolve category. */
  practiceId: string;
  /** Category label resolved server-side; composer reads this directly. */
  category: "breathing" | "rest" | "prep" | "unknown";
  completedAt: Date;
}

export interface PracticeContextState {
  profile: ProfileForContext | null;
  identities: IdentityForContext[];
  habits: HabitForContext[];
  logs: LogForContext[];
  reviews: ReviewForContext[];
  weeklyReviews: WeeklyReviewForContext[];
  protocol: ProtocolForContext | null;
  routines: {
    morning: RoutineForContext | null;
    evening: RoutineForContext | null;
  };
  health: HealthForContext | null;
  /**
   * Focus sessions within the trailing 7 days from `now`. Loader
   * windows this — the composer only cares about "this week". Empty
   * array when the user hasn't done any focus practice recently.
   */
  focusSessionsThisWeek: FocusSessionForContext[];
}

// ── Helpers ────────────────────────────────────────────────────────────

function toLogLookup(logs: LogForContext[]): LogLookup {
  const map = new Map<string, LogForContext>();
  for (const log of logs) {
    map.set(`${log.habitId}_${log.dateKey}`, log);
  }
  return (habitId, dateKey) => map.get(`${habitId}_${dateKey}`) ?? undefined;
}

function protocolStatus(
  protocol: ProtocolForContext,
  now: Date,
): { dayNum: number; phase: { name: string } | null } {
  const started = protocol.startedAt;
  const msPerDay = 24 * 60 * 60 * 1000;
  const dayNum = Math.max(1, Math.floor((now.getTime() - started.getTime()) / msPerDay) + 1);

  if (!protocol.phases || protocol.phases.length === 0) {
    return { dayNum, phase: null };
  }
  const active = protocol.phases.find(
    (p) => dayNum >= p.startDay && (!p.endDay || dayNum <= p.endDay),
  );
  return { dayNum, phase: active ? { name: active.name } : null };
}

// Human labels for health metrics, matching prototype output.
const HEALTH_LABELS: Record<keyof HealthMetricsForContext, { label: string; unit: string }> = {
  sleepHours: { label: "Sleep", unit: "h" },
  hrv: { label: "HRV", unit: "ms" },
  rhr: { label: "RHR", unit: "bpm" },
  recoveryScore: { label: "Recovery", unit: "%" },
  readiness: { label: "Readiness", unit: "%" },
  steps: { label: "Steps", unit: "" },
};

// Order preserved in the output — prototype iterates this exact array.
const HEALTH_ORDER: (keyof HealthMetricsForContext)[] = [
  "sleepHours",
  "hrv",
  "rhr",
  "recoveryScore",
  "readiness",
  "steps",
];

function avgMetric(
  dailyMetrics: Record<string, HealthMetricsForContext>,
  metric: keyof HealthMetricsForContext,
  days: number,
  skipToday: boolean,
  now: Date,
  tz: string,
): number | null {
  const values: number[] = [];
  for (let i = skipToday ? 1 : 0; i < days + (skipToday ? 1 : 0); i++) {
    const d = daysAgoIn(i, tz, now);
    const key = dateKeyFor(d, tz);
    const v = dailyMetrics[key]?.[metric];
    if (typeof v === "number") values.push(v);
  }
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

// ── composeHealthNarrative (task 4.7) ───────────────────────────────────

export function composeHealthNarrative(
  health: HealthForContext | null,
  now: Date,
  tz: string,
): string {
  if (!health) return "";
  const connected = Object.entries(health.providers)
    .filter(([, p]) => p?.connected)
    .map(([id]) => id);
  if (connected.length === 0) return "";

  const todayKey = dateKeyFor(now, tz);
  const yesterdayKey = dateKeyFor(daysAgoIn(1, tz, now), tz);
  const todayMetrics = health.dailyMetrics[todayKey] ?? null;
  const yesterdayMetrics = health.dailyMetrics[yesterdayKey] ?? null;
  const ref = todayMetrics ?? yesterdayMetrics;
  if (!ref) return `Connected: ${connected.join(", ")}. No recent readings yet.`;

  const parts: string[] = [`Connected: ${connected.join(", ")}.`];
  parts.push(`Most recent day (${todayMetrics ? "today" : "yesterday"}):`);

  for (const metric of HEALTH_ORDER) {
    const value = ref[metric];
    if (typeof value !== "number") continue;
    const def = HEALTH_LABELS[metric];
    const avg7 = avgMetric(health.dailyMetrics, metric, 7, true, now, tz);
    let delta = "";
    if (avg7 !== null) {
      const d = value - avg7;
      const pct = Math.round((d / avg7) * 100);
      if (Math.abs(pct) >= 5) delta = ` (${pct > 0 ? "+" : ""}${pct}% vs 7d avg)`;
    }
    parts.push(`  ${def.label}: ${value}${def.unit}${delta}`);
  }

  return parts.join("\n");
}

// ── composePracticeContext (task 4.6) ───────────────────────────────────

export interface ComposePracticeContextOptions {
  focusHabit?: HabitForContext | null;
  now?: Date;
  tz?: string;
}

export function composePracticeContext(
  state: PracticeContextState,
  options: ComposePracticeContextOptions = {},
): string {
  const { focusHabit = null, now = new Date(), tz = "America/Los_Angeles" } = options;
  const parts: string[] = [];
  const paused = state.habits.filter((h) => h.pausedAt);
  const logLookup = toLogLookup(state.logs);

  // PROFILE block — only emitted once onboarding completes.
  if (state.profile?.completedAt) {
    parts.push("PROFILE:");
    if (state.profile.name) parts.push(`Name: ${state.profile.name}`);
    if (state.profile.narrative) parts.push(state.profile.narrative);
    if (state.profile.coachingTone) parts.push(`Coaching tone: ${state.profile.coachingTone}`);
    if (state.profile.coachingNote) parts.push(`Note: ${state.profile.coachingNote}`);
    if (state.profile.commitmentHorizon && state.profile.commitmentHorizon !== "unclear") {
      parts.push(`Horizon: here for the ${state.profile.commitmentHorizon}`);
    }
    parts.push("");
  }

  // IDENTITIES + their habits with 30d consistency.
  if (state.identities.length > 0) {
    parts.push("IDENTITIES BEING BUILT:");
    for (const identity of state.identities) {
      parts.push(`· ${identity.name}`);
      const habitsForIdentity = state.habits.filter((h) => h.identityIds.includes(identity.id));
      for (const habit of habitsForIdentity) {
        const c30 = consistency(habit, logLookup, 30, tz, now);
        const pausedMarker = habit.pausedAt ? " [PAUSED]" : "";
        parts.push(
          `    – ${habit.name} (${describeFrequency(habit.frequency as Frequency)}, 30d: ${c30.pct}%)${pausedMarker}`,
        );
      }
    }
  }

  if (paused.length > 0) {
    parts.push(`\nPaused habits: ${paused.map((h) => h.name).join(", ")}`);
  }

  // ACTIVE PROTOCOL block — only when a protocol is live.
  if (state.protocol) {
    const status = protocolStatus(state.protocol, now);
    parts.push(
      `\nACTIVE PROTOCOL: ${state.protocol.title} (day ${status.dayNum} of ${state.protocol.durationDays})`,
    );
    if (status.phase) parts.push(`Current phase: ${status.phase.name}`);
  }

  // RECENT DAILY REVIEWS — most-recent 7.
  const recentDailyReviews = [...state.reviews]
    .sort((a, b) => b.ts.getTime() - a.ts.getTime())
    .slice(0, 7);
  if (recentDailyReviews.length > 0) {
    parts.push("\nRECENT DAILY REVIEWS:");
    for (const review of recentDailyReviews) {
      const bits: string[] = [];
      if (review.didWell) bits.push(`did well: "${review.didWell}"`);
      if (review.fellShort) bits.push(`fell short: "${review.fellShort}"`);
      if (review.tomorrow) bits.push(`tomorrow: "${review.tomorrow}"`);
      parts.push(`${review.dateKey}: ${bits.join(" | ")}`);
    }
  }

  // RECENT WEEKLY REVIEWS — most-recent 2.
  const recentWeekly = [...state.weeklyReviews]
    .sort((a, b) => b.ts.getTime() - a.ts.getTime())
    .slice(0, 2);
  if (recentWeekly.length > 0) {
    parts.push("\nRECENT WEEKLY REVIEWS:");
    for (const review of recentWeekly) {
      parts.push(`Week of ${review.weekKey}:`);
      for (const [question, answer] of Object.entries(review.answers)) {
        if (answer) parts.push(`  ${question}: "${answer}"`);
      }
    }
  }

  // Routines.
  if (state.routines.morning) {
    parts.push(
      `\nMorning routine: optimized for ${(state.routines.morning.optimizeFor ?? []).join(", ")}`,
    );
  }
  if (state.routines.evening) {
    parts.push(
      `Evening routine: optimized for ${(state.routines.evening.optimizeFor ?? []).join(", ")}`,
    );
  }

  // VITALS block from health providers.
  const healthNar = composeHealthNarrative(state.health, now, tz);
  if (healthNar) parts.push(`\nVITALS:\n${healthNar}`);

  // FOCUS block — this-week count + category breakdown. Task 7.8.
  // Emits nothing when the user hasn't done any practice this week so
  // the prompt doesn't spend tokens on a zero-signal block.
  if (state.focusSessionsThisWeek.length > 0) {
    const byCategory = state.focusSessionsThisWeek.reduce<Record<string, number>>((acc, s) => {
      acc[s.category] = (acc[s.category] ?? 0) + 1;
      return acc;
    }, {});
    // Stable readable order: breathing → rest → prep. "unknown"
    // trails behind — shouldn't happen once FOCUS_PRACTICES is the
    // authoritative id list, but defensive against drift.
    const order: ("breathing" | "rest" | "prep" | "unknown")[] = [
      "breathing",
      "rest",
      "prep",
      "unknown",
    ];
    const breakdown = order
      .filter((c) => byCategory[c])
      .map((c) => `${c} ${byCategory[c]}`)
      .join(", ");
    parts.push(`\nFocus this week: ${state.focusSessionsThisWeek.length} (${breakdown})`);
  }

  // FOCUS block — only when the coach is asked about a specific habit.
  if (focusHabit) {
    const c7 = consistency(focusHabit, logLookup, 7, tz, now);
    const c30 = consistency(focusHabit, logLookup, 30, tz, now);
    const friction = frictionSummary(focusHabit, logLookup, 30, tz, now);
    parts.push(`\nFOCUS: The person is asking about "${focusHabit.name}" specifically.`);
    const frictionCount = friction.topCount > 0 ? ` (${friction.topCount}x)` : "";
    parts.push(
      `7d: ${c7.pct}%, 30d: ${c30.pct}%, top friction: ${friction.topReasonId ?? "none"}${frictionCount}`,
    );
    if (focusHabit.why) parts.push(`Why: ${focusHabit.why}`);
    if (focusHabit.howToStart) parts.push(`Original start guidance: ${focusHabit.howToStart}`);
  }

  return parts.join("\n");
}

// ── composeWeekSnapshot (task 4.7) ──────────────────────────────────────

export interface WeekSnapshotHabit {
  name: string;
  freq: string;
  scheduled: number;
  completions: number;
  skipped: number;
  pct: number;
  topSkip: string | null;
}

export interface WeekSnapshot {
  weekKey: string;
  habits: WeekSnapshotHabit[];
  reviews: ReviewForContext[];
  weeklyReview: WeeklyReviewForContext | null;
  protocol: {
    title: string;
    status: { dayNum: number; phase: { name: string } | null };
  } | null;
  identities: string[];
}

/**
 * Build a one-week aggregate for the essay / weekly-review prompt.
 * `weekKey` is the Monday date key; the snapshot covers Mon..Sun (or
 * up to `now` if the week hasn't finished).
 */
export function composeWeekSnapshot(
  state: PracticeContextState,
  weekKey: string,
  now: Date = new Date(),
  tz: string = "America/Los_Angeles",
): WeekSnapshot {
  // Iterate the week as dateKey strings (Mon..Sun) in the user's TZ.
  // Comparing dateKey strings lexicographically is equivalent to date
  // comparison because the format is YYYY-MM-DD zero-padded. This avoids
  // the TZ-construction bug where `new Date(Date.UTC(y, m-1, d))` for a
  // weekKey in LA-anchored time would drift an hour into the prior LA
  // date once dateKeyFor applies the TZ conversion.
  const todayKey = dateKeyFor(now, tz);
  const dayKeys = weekKeyToDayKeys(weekKey);
  const logLookup = toLogLookup(state.logs);

  const habits: WeekSnapshotHabit[] = [];
  for (const habit of state.habits.filter((h) => !h.pausedAt)) {
    let completions = 0;
    let scheduled = 0;
    let skipped = 0;
    const skipReasons: Record<string, number> = {};

    for (const dk of dayKeys) {
      if (dk > todayKey) break;

      // For times_per_week habits the prototype counted every day of the
      // week (not just scheduled days) because the cap is weekly, not
      // per-weekday. Mirror that exactly.
      const isTpw = habit.frequency.type === "times_per_week";
      if (!isTpw && !isScheduledDayKey(habit, dk)) continue;

      scheduled++;
      const log = logLookup(habit.id, dk);
      if (log?.completed) completions++;
      else if (log && !log.completed) {
        skipped++;
        if (log.frictionReason) {
          skipReasons[log.frictionReason] = (skipReasons[log.frictionReason] ?? 0) + 1;
        }
      }
    }

    const topSkipEntry = Object.entries(skipReasons).sort((a, b) => b[1] - a[1])[0];
    habits.push({
      name: habit.name,
      freq: describeFrequency(habit.frequency as Frequency),
      scheduled,
      completions,
      skipped,
      pct: scheduled > 0 ? Math.round((completions / scheduled) * 100) : 0,
      topSkip: topSkipEntry?.[0] ?? null,
    });
  }

  // Reviews for the 7 days of the week (that have happened).
  const reviewsThisWeek: ReviewForContext[] = [];
  for (const dk of dayKeys) {
    if (dk > todayKey) break;
    const match = state.reviews.find((r) => r.dateKey === dk);
    if (match) reviewsThisWeek.push(match);
  }

  const weeklyReview = state.weeklyReviews.find((w) => w.weekKey === weekKey) ?? null;
  const protocol = state.protocol
    ? {
        title: state.protocol.title,
        status: protocolStatus(state.protocol, now),
      }
    : null;

  return {
    weekKey,
    habits,
    reviews: reviewsThisWeek,
    weeklyReview,
    protocol,
    identities: state.identities.map((i) => i.name),
  };
}

/**
 * Produce the 7 Mon..Sun dateKey strings from a weekKey (which is itself
 * the Monday dateKey). Pure string arithmetic — no Date construction,
 * so no TZ drift.
 */
function weekKeyToDayKeys(weekKey: string): string[] {
  // `weekDateKeys(parseDateKey(weekKey), anyTz)` would work but round-trips
  // through Date objects. Simpler: parse the parts, increment the day.
  const [y, m, d] = weekKey.split("-").map(Number);
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(Date.UTC(y, m - 1, d + i));
    const yy = date.getUTCFullYear();
    const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(date.getUTCDate()).padStart(2, "0");
    out.push(`${yy}-${mm}-${dd}`);
  }
  return out;
}

// ── DB loaders ──────────────────────────────────────────────────────────

/**
 * Load the context state from the DB for a given user. Composer-ready:
 * fields this phase hasn't populated yet (reviews, weeklyReviews,
 * protocol, routines, health) return empty / null and the composer
 * silently omits their sections. Phase 5 fills reviews + weeklyReviews,
 * Phase 6 fills routines, Phase 9 fills protocol, Phase 11b/c fill health.
 *
 * Loads last-30-days of habit logs — matches the widest window the
 * composer looks at (the 30-day consistency stat) so composition never
 * needs to fall back to "no data" within a window.
 */
export async function loadPracticeContextState(
  userId: string,
  now: Date = new Date(),
  tz: string = "America/Los_Angeles",
): Promise<PracticeContextState> {
  const thirtyDaysAgo = daysAgoIn(29, tz, now);
  const windowStartKey = dateKeyFor(thirtyDaysAgo, tz);

  const sevenDaysAgo = daysAgoIn(6, tz, now);
  const [profile, identities, habitRows, logRows, dailyReviewRows, weeklyReviewRows, focusRows] =
    await Promise.all([
      prisma.userProfile.findUnique({ where: { userId } }),
      prisma.identity.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
      }),
      prisma.habit.findMany({
        where: { userId },
        include: {
          identities: {
            orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          },
        },
      }),
      prisma.habitLog.findMany({
        where: { userId, dateKey: { gte: windowStartKey } },
      }),
      // Top 14 daily reviews — the composer only renders top 7, but
      // keeping the window generous absorbs gaps in logging (a missed
      // day shouldn't empty the "RECENT REVIEWS" block).
      prisma.dailyReview.findMany({
        where: { userId },
        orderBy: { ts: "desc" },
        take: 14,
      }),
      // Top 8 weekly reviews — composer uses top 2 for context; pattern
      // synthesis (6.7) reads up to 8 and runs on its own query, but
      // having them loaded here means the weekly-essay route doesn't
      // re-query for its own prompt context.
      prisma.weeklyReview.findMany({
        where: { userId },
        orderBy: { weekKey: "desc" },
        take: 8,
      }),
      // Focus sessions in the last 7 days — the composer's "Focus this
      // week" line counts them + breaks down by category. Small window
      // → small payload even for power users.
      prisma.focusSession.findMany({
        where: { userId, completedAt: { gte: sevenDaysAgo } },
        orderBy: { completedAt: "desc" },
        select: { practiceId: true, completedAt: true },
      }),
    ]);

  const habits: HabitForContext[] = habitRows.map((h) => ({
    id: h.id,
    type: h.type as "boolean" | "quantitative",
    target: h.target,
    frequency: h.frequency as unknown as Frequency,
    pausedAt: h.pausedAt,
    name: h.name,
    why: h.why,
    howToStart: h.howToStart,
    identityIds: h.identities.map((hi) => hi.identityId),
  }));

  const logs: LogForContext[] = logRows.map((l) => ({
    habitId: l.habitId,
    dateKey: l.dateKey,
    completed: l.completed,
    quantity: l.quantity,
    frictionReason: l.frictionReason,
  }));

  const reviews: ReviewForContext[] = dailyReviewRows.map((r) => ({
    dateKey: r.dateKey,
    ts: r.ts,
    didWell: r.didWell,
    fellShort: r.fellShort,
    tomorrow: r.tomorrow,
  }));

  const weeklyReviews: WeeklyReviewForContext[] = weeklyReviewRows.map((r) => {
    // WeeklyReview.answers is a Json column; narrow to the expected
    // { [question]: answer | null } shape. Non-string/non-null values
    // silently drop out — defensive against schema drift.
    const answers: Record<string, string | null> = {};
    const raw = r.answers;
    if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [key, value] of Object.entries(raw)) {
        if (typeof value === "string") answers[key] = value;
        else if (value === null) answers[key] = null;
      }
    }
    return { weekKey: r.weekKey, ts: r.ts, answers };
  });

  const focusSessionsThisWeek: FocusSessionForContext[] = focusRows.map((r) => {
    const practice = getFocusPractice(r.practiceId);
    return {
      practiceId: r.practiceId,
      category: practice?.category ?? "unknown",
      completedAt: r.completedAt,
    };
  });

  return {
    profile: profile
      ? {
          name: profile.name,
          narrative: profile.narrative,
          coachingTone: profile.coachingTone,
          coachingNote: profile.coachingNote,
          commitmentHorizon: profile.commitmentHorizon,
          completedAt: profile.completedAt,
        }
      : null,
    identities: identities.map((i) => ({ id: i.id, name: i.name })),
    habits,
    logs,
    // Phase 6: reviews + weeklyReviews are now populated. The composer
    // renders RECENT DAILY REVIEWS (top 7) and RECENT WEEKLY REVIEWS
    // (top 2) from these.
    reviews,
    weeklyReviews,
    // Phase 9 populates protocols; Phase 6 populates routines; Phase 11b/c
    // populate health. Composer sections stay absent until their owners land.
    protocol: null,
    routines: { morning: null, evening: null },
    health: null,
    focusSessionsThisWeek,
  };
}

/**
 * Top-level convenience — loads state + composes. The common case for
 * Phase 4.11's session-plan route. Callers needing the full state
 * object (e.g. to pass to multiple composers) use `loadPracticeContextState`
 * directly.
 */
export async function buildPracticeContext(
  userId: string,
  focusHabitId?: string,
  now: Date = new Date(),
  tz: string = "America/Los_Angeles",
): Promise<string> {
  const state = await loadPracticeContextState(userId, now, tz);
  const focusHabit = focusHabitId
    ? (state.habits.find((h) => h.id === focusHabitId) ?? null)
    : null;
  return composePracticeContext(state, { focusHabit, now, tz });
}

/**
 * Derive scheduled status directly from a dateKey, without re-entering
 * Date-with-TZ math. dateKey is already in the user's TZ, so we only
 * need to know its day-of-week — which is a deterministic function of
 * the date fields alone. Constructing a UTC Date from the parts gives
 * the right day-of-week because the key's Y-M-D maps to the same
 * day-of-week in every timezone.
 */
function isScheduledDayKey(habit: HabitForContext, dateKey: string): boolean {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const jsDay = utc.getUTCDay();
  const isoDay = jsDay === 0 ? 7 : jsDay;

  switch (habit.frequency.type) {
    case "daily":
      return true;
    case "weekdays":
      return isoDay >= 1 && isoDay <= 5;
    case "custom_days":
      return habit.frequency.daysOfWeek.includes(isoDay);
    case "times_per_week":
      // Caller should skip this function for tpw — handled at caller site.
      return true;
    default:
      return false;
  }
}
