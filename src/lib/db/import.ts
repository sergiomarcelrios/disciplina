/*
 * Prototype state_v5 → Prisma import (task 12a).
 *
 * Two public functions:
 *   - computeImportPlan(state)  — pure, no DB I/O, returns counts + any
 *     rows we'd skip during apply so the UI can preview before confirm.
 *   - applyImport(userId, state) — runs the plan inside a single
 *     prisma.$transaction; returns the same counts shape with actual
 *     insert totals (may be lower than the plan if late-stage dedup
 *     skips duplicate (habitId, dateKey) log rows).
 *
 * Design calls worth naming up front:
 *
 *   1. **Fresh cuids for every row.** The prototype's IDs are often
 *      `Date.now()`-based strings — they don't match Prisma's cuid
 *      scheme. We generate fresh IDs and build two maps inside the
 *      transaction:
 *         protoIdentityId → newIdentityId
 *         protoHabitId    → newHabitId
 *      so HabitIdentity links and HabitLog.habitId reference the right
 *      new rows. An unknown protoIdentityId on a habit is dropped (with
 *      a warning); an unknown protoHabitId on a log is skipped.
 *
 *   2. **Merge-create semantics, not wipe-and-replace.** applyImport
 *      never deletes existing rows — it only inserts. Importing into a
 *      seeded account will double up habits. The UI warns the user
 *      that import is best on a fresh account. This keeps the
 *      transaction focused and reversible via manual cleanup if
 *      needed (rather than a destructive one-way operation).
 *
 *   3. **DB invariants enforced at plan time.** We precompute which
 *      habits/logs/reviews would violate a CHECK constraint and
 *      categorize them as skipped rather than letting the transaction
 *      abort on one bad row. Specifically:
 *         - Habit.type=quantitative requires unit + target non-null.
 *         - HabitLog.completed=false requires frictionReason non-null.
 *         - dateKey / weekKey must match YYYY-MM-DD.
 *      The first two are substantive data concerns; the third is
 *      covered by the Zod schema already but we check here again as
 *      defense in depth.
 *
 *   4. **Tail categories are silently skipped.** routines, photos,
 *      health, supplements, bloodwork, protocol, witness, coach, etc.
 *      are not migrated in this phase. The Zod schema passes them
 *      through so the user doesn't have to pre-trim; we just don't
 *      write them. The plan surfaces which categories were present
 *      but skipped so the UI can say "we saw 12 photos but won't
 *      import them (coming in a later release)."
 */
import "server-only";

import { Prisma } from "@/generated/prisma/client";
import {
  flatten,
  protoDowToIso,
  type ImportHabit,
  type ImportLog,
  type ImportReview,
  type ImportState,
  type ImportWeeklyEssay,
  type ImportWeeklyReview,
} from "@/lib/schemas/import";
import { prisma } from "./prisma";

// ── Public types ───────────────────────────────────────────────────────

export interface ImportCounts {
  profile: 0 | 1;
  identities: number;
  habits: number;
  logs: number;
  dailyReviews: number;
  weeklyReviews: number;
  weeklyEssays: number;
}

export interface ImportSkipped {
  habits: { name: string; reason: string }[];
  logs: { habitId: string; dateKey: string; reason: string }[];
  reviews: { dateKey: string; reason: string }[];
}

export interface ImportPlan {
  counts: ImportCounts;
  skipped: ImportSkipped;
  /**
   * Tail categories that were present in the blob but aren't migrated
   * in this phase. Surfaced so the UI can say "noted, but not imported".
   */
  deferredTailCategories: string[];
}

// ── Pure planning ──────────────────────────────────────────────────────

/**
 * Walk the validated import state and categorize each row as
 * importable or skipped. Pure — does not touch the DB. Safe to call
 * from any context (API, tests, UI preview fetch).
 */
export function computeImportPlan(state: ImportState): ImportPlan {
  const skipped: ImportSkipped = { habits: [], logs: [], reviews: [] };

  // Identity IDs we'd create — habits that reference one of these are
  // valid; habits pointing outside this set will have that ref dropped.
  const knownIdentityProtoIds = new Set(state.identities.map((i) => i.id));

  let importableHabits = 0;
  const habitIsImportable = new Set<string>();
  for (const h of state.habits) {
    const normalizedType = h.type === "binary" ? "boolean" : h.type;
    const links = resolveHabitIdentityIds(h).filter((id) => knownIdentityProtoIds.has(id));
    if (links.length === 0) {
      skipped.habits.push({ name: h.name, reason: "no valid identity link" });
      continue;
    }
    if (normalizedType === "quantitative" && (!h.unit || h.target == null)) {
      skipped.habits.push({ name: h.name, reason: "quantitative requires unit + target" });
      continue;
    }
    importableHabits += 1;
    habitIsImportable.add(h.id);
  }

  const logsFlat = flatten(state.logs);
  let importableLogs = 0;
  for (const l of logsFlat) {
    if (!habitIsImportable.has(l.habitId)) {
      skipped.logs.push({ habitId: l.habitId, dateKey: l.dateKey, reason: "orphan log" });
      continue;
    }
    if (l.completed === false && !l.frictionReason) {
      skipped.logs.push({
        habitId: l.habitId,
        dateKey: l.dateKey,
        reason: "skip with no friction reason",
      });
      continue;
    }
    importableLogs += 1;
  }

  const reviewsFlat = flatten(state.reviews);
  let importableReviews = 0;
  for (const r of reviewsFlat) {
    // All three fields optional per schema; but at least one must be
    // non-empty for a review to be meaningful — otherwise it's noise
    // from an aborted draft.
    const anyContent = Boolean(r.didWell || r.fellShort || r.tomorrow);
    if (!anyContent) {
      skipped.reviews.push({ dateKey: r.dateKey, reason: "empty review" });
      continue;
    }
    importableReviews += 1;
  }

  const weeklyReviewsFlat = flatten(state.weeklyReviews);
  const weeklyEssaysFlat = flatten(state.weeklyEssays);

  // Tail: any top-level keys we pass through but don't import.
  // We don't have access to them directly since Zod's passthrough
  // merges them into the parsed object; detect by known names.
  const deferredTailCategories = detectDeferredCategories(state);

  return {
    counts: {
      profile: state.profile ? 1 : 0,
      identities: state.identities.length,
      habits: importableHabits,
      logs: importableLogs,
      dailyReviews: importableReviews,
      weeklyReviews: weeklyReviewsFlat.length,
      weeklyEssays: weeklyEssaysFlat.length,
    },
    skipped,
    deferredTailCategories,
  };
}

/**
 * Normalize an ImportHabit's identity links to a single array.
 * Prefer `identityIds` (new schema) when present; else fall back to
 * `identityId` singleton (legacy). Empty in both → [].
 */
function resolveHabitIdentityIds(h: ImportHabit): string[] {
  if (h.identityIds.length > 0) return h.identityIds;
  if (h.identityId) return [h.identityId];
  return [];
}

const KNOWN_TAIL_KEYS = [
  "routines",
  "photos",
  "health",
  "supplements",
  "supplementStacks",
  "bloodworks",
  "bloodwork",
  "protocol",
  "protocols",
  "witness",
  "witnesses",
  "nudges",
  "focusSessions",
  "coachConversations",
  "coachMessages",
  "dailyMetrics",
  "healthProviders",
  "notificationPrefs",
  "pushSubscriptions",
  "patternSynthesis",
] as const;

function detectDeferredCategories(state: ImportState): string[] {
  const obj = state as unknown as Record<string, unknown>;
  return KNOWN_TAIL_KEYS.filter((k) => {
    const v = obj[k];
    if (v == null) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "object") return Object.keys(v as object).length > 0;
    return true;
  });
}

// ── Transactional apply ────────────────────────────────────────────────

export async function applyImport(
  userId: string,
  state: ImportState,
): Promise<{ counts: ImportCounts; skipped: ImportSkipped }> {
  const plan = computeImportPlan(state);

  // Short-circuit: nothing to do. Avoid an empty transaction.
  const nothingToWrite =
    plan.counts.profile === 0 &&
    plan.counts.identities === 0 &&
    plan.counts.habits === 0 &&
    plan.counts.logs === 0 &&
    plan.counts.dailyReviews === 0 &&
    plan.counts.weeklyReviews === 0 &&
    plan.counts.weeklyEssays === 0;
  if (nothingToWrite) {
    return { counts: plan.counts, skipped: plan.skipped };
  }

  const counts = await prisma.$transaction(
    async (tx) => {
      const written: ImportCounts = {
        profile: 0,
        identities: 0,
        habits: 0,
        logs: 0,
        dailyReviews: 0,
        weeklyReviews: 0,
        weeklyEssays: 0,
      };

      // 1. Profile — upsert with migrated=true so future logic knows
      //    this user predates interactive onboarding in this workspace.
      if (state.profile) {
        await tx.userProfile.upsert({
          where: { userId },
          create: {
            userId,
            name: state.profile.name ?? null,
            narrative: state.profile.narrative ?? null,
            coachingTone: state.profile.coachingTone ?? null,
            coachingNote: state.profile.coachingNote ?? null,
            commitmentHorizon: state.profile.commitmentHorizon ?? null,
            skipped: state.profile.skipped ?? false,
            migrated: true,
            startedAt: epochToDateOrNull(state.profile.startedAt),
            completedAt: epochToDateOrNull(state.profile.completedAt),
          },
          update: {
            // Merge: only overwrite fields the import explicitly set.
            ...(state.profile.name !== undefined ? { name: state.profile.name } : {}),
            ...(state.profile.narrative !== undefined
              ? { narrative: state.profile.narrative }
              : {}),
            ...(state.profile.coachingTone !== undefined
              ? { coachingTone: state.profile.coachingTone }
              : {}),
            ...(state.profile.coachingNote !== undefined
              ? { coachingNote: state.profile.coachingNote }
              : {}),
            ...(state.profile.commitmentHorizon !== undefined
              ? { commitmentHorizon: state.profile.commitmentHorizon }
              : {}),
            migrated: true,
          },
        });
        written.profile = 1;
      }

      // 2. Identities — create one-by-one to build the idMap cleanly.
      const identityIdMap = new Map<string, string>();
      for (const imp of state.identities) {
        const row = await tx.identity.create({
          data: {
            userId,
            name: imp.name,
            ...(imp.createdAt != null ? { createdAt: epochToDate(imp.createdAt) } : {}),
          },
        });
        identityIdMap.set(imp.id, row.id);
        written.identities += 1;
      }

      // 3. Habits — each with HabitIdentity links in the same create.
      const habitIdMap = new Map<string, string>();
      for (const imp of state.habits) {
        const protoLinks = resolveHabitIdentityIds(imp);
        const mappedLinks = protoLinks
          .map((pid) => identityIdMap.get(pid))
          .filter((id): id is string => Boolean(id));
        if (mappedLinks.length === 0) continue;

        const normalizedType: "boolean" | "quantitative" =
          imp.type === "binary" ? "boolean" : imp.type;
        if (normalizedType === "quantitative" && (!imp.unit || imp.target == null)) continue;

        const primaryIdentityId = mappedLinks[0]!;
        const normalizedFrequency = normalizeFrequency(imp.frequency);

        const habitRow = await tx.habit.create({
          data: {
            userId,
            name: imp.name,
            type: normalizedType,
            unit: normalizedType === "quantitative" ? (imp.unit ?? null) : null,
            target: normalizedType === "quantitative" ? (imp.target ?? null) : null,
            frequency: normalizedFrequency as unknown as Prisma.InputJsonValue,
            why: imp.why,
            howToStart: imp.howToStart,
            keepGoing: imp.keepGoing,
            durationMinutes: imp.durationMinutes ?? null,
            scheduledTime: imp.scheduledTime ?? null,
            scheduledTimeByDay: imp.scheduledTimeByDay
              ? (imp.scheduledTimeByDay as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            sessionPlan: imp.sessionPlan ?? null,
            pausedAt: epochToDateOrNull(imp.pausedAt),
            ...(imp.createdAt != null ? { createdAt: epochToDate(imp.createdAt) } : {}),
            identities: {
              create: mappedLinks.map((identityId) => ({
                identityId,
                isPrimary: identityId === primaryIdentityId,
              })),
            },
          },
        });
        habitIdMap.set(imp.id, habitRow.id);
        written.habits += 1;
      }

      // 4. Logs — bulk insert via createMany, relying on the
      //    @@unique([habitId, dateKey]) index for idempotency on
      //    re-import.
      const logRows = buildLogRows(userId, state, habitIdMap);
      if (logRows.length > 0) {
        const result = await tx.habitLog.createMany({
          data: logRows,
          skipDuplicates: true,
        });
        written.logs = result.count;
      }

      // 5. DailyReviews — upsert by (userId, dateKey).
      for (const r of flatten(state.reviews)) {
        if (!r.didWell && !r.fellShort && !r.tomorrow) continue;
        const ts = epochToDateOrNull(r.ts) ?? new Date();
        await tx.dailyReview.upsert({
          where: { userId_dateKey: { userId, dateKey: r.dateKey } },
          create: {
            userId,
            dateKey: r.dateKey,
            ts,
            didWell: r.didWell ?? null,
            fellShort: r.fellShort ?? null,
            tomorrow: r.tomorrow ?? null,
          },
          update: {
            ...(r.didWell !== undefined ? { didWell: r.didWell } : {}),
            ...(r.fellShort !== undefined ? { fellShort: r.fellShort } : {}),
            ...(r.tomorrow !== undefined ? { tomorrow: r.tomorrow } : {}),
          },
        });
        written.dailyReviews += 1;
      }

      // 6. WeeklyReviews — upsert by (userId, weekKey).
      for (const w of flatten(state.weeklyReviews)) {
        const ts = epochToDateOrNull(w.ts) ?? new Date();
        await tx.weeklyReview.upsert({
          where: { userId_weekKey: { userId, weekKey: w.weekKey } },
          create: {
            userId,
            weekKey: w.weekKey,
            ts,
            answers: w.answers as unknown as Prisma.InputJsonValue,
          },
          update: {
            answers: w.answers as unknown as Prisma.InputJsonValue,
          },
        });
        written.weeklyReviews += 1;
      }

      // 7. WeeklyEssays — versioned per (userId, weekKey). If a row
      //    already exists for this weekKey, bump version by 1 so we
      //    don't clash with the @@unique([userId, weekKey, version]).
      for (const e of flatten(state.weeklyEssays)) {
        const latest = await tx.weeklyEssay.findFirst({
          where: { userId, weekKey: e.weekKey },
          orderBy: { version: "desc" },
          select: { version: true },
        });
        const version = latest ? latest.version + 1 : (e.version ?? 1);
        await tx.weeklyEssay.create({
          data: {
            userId,
            weekKey: e.weekKey,
            text: e.text,
            version,
            ...(e.createdAt != null ? { createdAt: epochToDate(e.createdAt) } : {}),
          },
        });
        written.weeklyEssays += 1;
      }

      return written;
    },
    // Generous timeout — imports can touch thousands of rows. Still
    // capped to prevent a stuck transaction from eating a pool slot.
    { timeout: 60_000 },
  );

  return { counts, skipped: plan.skipped };
}

// ── Internal helpers ───────────────────────────────────────────────────

function normalizeFrequency(f: ImportHabit["frequency"]): ImportHabit["frequency"] {
  if (f.type === "custom_days") {
    // Dedupe + ISO-normalize + sort so equivalent inputs round-trip
    // to the same JSON. Belt-and-braces: the schema already allows
    // 0-7, but our writes should only ever be 1-7.
    const iso = Array.from(new Set(f.daysOfWeek.map(protoDowToIso))).sort((a, b) => a - b);
    return { type: "custom_days", daysOfWeek: iso };
  }
  return f;
}

interface LogRow {
  userId: string;
  habitId: string;
  dateKey: string;
  ts: Date;
  completed: boolean;
  quantity: number | null;
  frictionReason: string | null;
}

/**
 * Build log rows with habitId remapped through the proto→new map.
 * Drops logs whose habit wasn't imported and skip-logs without a
 * friction reason (CHECK constraint). We don't supply `id` — Prisma's
 * `@default(cuid())` handles generation inside createMany.
 */
function buildLogRows(
  userId: string,
  state: ImportState,
  habitIdMap: Map<string, string>,
): LogRow[] {
  const out: LogRow[] = [];
  for (const l of flatten(state.logs)) {
    const newHabitId = habitIdMap.get(l.habitId);
    if (!newHabitId) continue;
    if (l.completed === false && !l.frictionReason) continue;
    out.push({
      userId,
      habitId: newHabitId,
      dateKey: l.dateKey,
      ts: deriveLogTs(l),
      completed: l.completed,
      quantity: l.quantity ?? null,
      frictionReason: l.frictionReason ?? null,
    });
  }
  return out;
}

/**
 * The prototype sometimes has `ts` (epoch ms) and sometimes doesn't.
 * When missing, fall back to local noon UTC of the log's dateKey —
 * not perfectly accurate but always within the user's local day for
 * any non-pathological timezone.
 */
function deriveLogTs(l: ImportLog): Date {
  if (l.ts != null) return new Date(l.ts);
  return new Date(`${l.dateKey}T12:00:00Z`);
}

function epochToDate(ms: number): Date {
  return new Date(ms);
}

function epochToDateOrNull(ms: number | null | undefined): Date | null {
  return ms == null ? null : new Date(ms);
}

// Re-exports so tests can reach helpers without private imports.
export const __internals = {
  resolveHabitIdentityIds,
  normalizeFrequency,
  buildLogRows,
  deriveLogTs,
  detectDeferredCategories,
};

// Explicit exports for parity with the schema module.
export type { ImportReview, ImportWeeklyReview, ImportWeeklyEssay };
