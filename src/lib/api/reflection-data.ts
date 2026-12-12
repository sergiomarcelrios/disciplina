import { prisma } from "@/lib/db/prisma";
import { getFocusPractice } from "@/lib/constants/focus";

import type { AuthContext } from "./server";

/*
 * Shared server helper for the Reflection surface. Used by:
 *   - GET /api/reflection (client-side TanStack fetch)
 *   - The Reflection page's SSR prefetch
 *
 * Keeping the composition logic in one place means the route + SSR
 * never drift — every reflection load sees the same shape regardless
 * of whether it came from `next` during render or `fetch` from the
 * browser.
 */

export interface ReflectionProfileDto {
  name: string | null;
  narrative: string | null;
  coachingTone: string | null;
  coachingNote: string | null;
  commitmentHorizon: string | null;
  completedAt: string | null;
  skipped: boolean;
}

export interface ReflectionWeeklyReviewDto {
  weekKey: string;
  answers: Record<string, string | null>;
}

export interface ReflectionWeeklyEssayDto {
  weekKey: string;
  version: number;
  text: string;
  createdAt: string;
}

export interface ReflectionPayload {
  profile: ReflectionProfileDto | null;
  patternSynthesis: {
    themes: string[];
    tensions: string[];
    openings: string[];
    sourceWeekCount: number;
    generatedAt: string;
  } | null;
  weeklyReviewCount: number;
  weeklyEssays: ReflectionWeeklyEssayDto[];
  weeklyReviewsForArchive: ReflectionWeeklyReviewDto[];
  /**
   * FocusSession tally for the trailing 7 days (task 7.9). Surfaces on
   * the Reflection page. Keys are category ids (breathing/rest/prep)
   * plus a `total`. No ids for "unknown" — if a future catalog edit
   * removes a practice while old rows reference it, the server fills
   * the gap silently instead of crashing the page.
   */
  focusThisWeek: {
    total: number;
    breathing: number;
    rest: number;
    prep: number;
  };
}

export const ARCHIVE_WEEKLY_REVIEW_LIMIT = 24;

export async function getReflectionData(ctx: AuthContext): Promise<ReflectionPayload> {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [profileRow, synthesisRow, essays, weeklyReviews, focusRows] = await Promise.all([
    prisma.userProfile.findUnique({
      where: { userId: ctx.userId },
      select: {
        name: true,
        narrative: true,
        coachingTone: true,
        coachingNote: true,
        commitmentHorizon: true,
        completedAt: true,
        skipped: true,
      },
    }),
    prisma.patternSynthesis.findUnique({
      where: { userId: ctx.userId },
      select: {
        themes: true,
        tensions: true,
        openings: true,
        sourceWeekCount: true,
        generatedAt: true,
      },
    }),
    prisma.weeklyEssay.findMany({
      where: { userId: ctx.userId },
      orderBy: [{ weekKey: "desc" }, { version: "desc" }],
      distinct: ["weekKey"],
      select: { weekKey: true, version: true, text: true, createdAt: true },
    }),
    prisma.weeklyReview.findMany({
      where: { userId: ctx.userId },
      orderBy: { weekKey: "desc" },
      select: { weekKey: true, answers: true },
    }),
    prisma.focusSession.findMany({
      where: { userId: ctx.userId, completedAt: { gte: sevenDaysAgo } },
      select: { practiceId: true },
    }),
  ]);

  // Tally focus sessions by category. Unknown practice ids (e.g. a
  // removed catalog entry) drop from the count silently.
  const focusThisWeek = {
    total: 0,
    breathing: 0,
    rest: 0,
    prep: 0,
  };
  for (const row of focusRows) {
    const practice = getFocusPractice(row.practiceId);
    if (!practice) continue;
    focusThisWeek.total++;
    focusThisWeek[practice.category]++;
  }

  // Walk reviews once: count non-empty rows AND collect the first N
  // for the archive. One pass keeps the Json-narrow loop cheap.
  let weeklyReviewCount = 0;
  const weeklyReviewsForArchive: ReflectionWeeklyReviewDto[] = [];
  for (const row of weeklyReviews) {
    const raw = row.answers;
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) continue;
    const answers: Record<string, string | null> = {};
    let hasContent = false;
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === "string") {
        answers[key] = value;
        if (value.trim().length > 0) hasContent = true;
      } else if (value === null) {
        answers[key] = null;
      }
    }
    if (!hasContent) continue;
    weeklyReviewCount++;
    if (weeklyReviewsForArchive.length < ARCHIVE_WEEKLY_REVIEW_LIMIT) {
      weeklyReviewsForArchive.push({ weekKey: row.weekKey, answers });
    }
  }

  return {
    profile: profileRow
      ? {
          name: profileRow.name,
          narrative: profileRow.narrative,
          coachingTone: profileRow.coachingTone,
          coachingNote: profileRow.coachingNote,
          commitmentHorizon: profileRow.commitmentHorizon,
          completedAt: profileRow.completedAt?.toISOString() ?? null,
          skipped: profileRow.skipped,
        }
      : null,
    patternSynthesis: synthesisRow
      ? {
          themes: synthesisRow.themes,
          tensions: synthesisRow.tensions,
          openings: synthesisRow.openings,
          sourceWeekCount: synthesisRow.sourceWeekCount,
          generatedAt: synthesisRow.generatedAt.toISOString(),
        }
      : null,
    weeklyReviewCount,
    weeklyEssays: essays.map((e) => ({
      weekKey: e.weekKey,
      version: e.version,
      text: e.text,
      createdAt: e.createdAt.toISOString(),
    })),
    weeklyReviewsForArchive,
    focusThisWeek,
  };
}
