import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { callClaude, ClaudeMissingKeyError, ClaudeRateLimitError } from "@/lib/claude/client";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import {
  PATTERNS_SYSTEM_PROMPT,
  buildPatternsUserPrompt,
  type WeeklyReviewForPatterns,
} from "@/lib/prompts/patterns";
import {
  SYNTHESIZE_PATTERNS_TOOL,
  synthesizedPatternsSchema,
} from "@/lib/prompts/patterns-synthesis";

/*
 * POST /api/claude/synthesize (task 6.7)
 *
 * Reads the user's 8 most recent weekly reviews, gates to ≥ 3 non-empty
 * rows, calls Sonnet (D15) one-shot with the `synthesize_patterns` tool
 * (D8), and upserts the result into `PatternSynthesis` — single row per
 * user, regeneration overwrites.
 *
 * Non-streaming per D9 — tool use isn't streamed; the three arrays come
 * back once. Response envelope: `{ synthesis, sourceWeekCount, generatedAt }`
 * so the UI can render immediately and show "read across N weeks."
 *
 * Errors mapped to HTTP:
 *   - 400 validation              (Claude's tool input fails Zod)
 *   - 401 unauthenticated
 *   - 403 forbidden               (CSRF mismatch)
 *   - 409 insufficient_reviews    (< 3 non-empty weekly reviews)
 *   - 429 rate_limited
 *   - 502 upstream_no_tool_use    (Claude returned prose instead of tool)
 *   - 503 unavailable             (ANTHROPIC_API_KEY missing)
 *   - 500 internal
 */

export const runtime = "nodejs";

const MAX_WEEKS = 8;
const MIN_WEEKS_FOR_SYNTHESIS = 3;

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  // Read the 8 most recent weekly reviews. Ordered by `weekKey DESC`
  // (string-sortable because YYYY-MM-DD is zero-padded). The filter to
  // "reviews with any non-empty answer" happens in app code — pushing
  // that into SQL would need a Json containment predicate that's
  // fragile across Postgres versions.
  const rows = await prisma.weeklyReview.findMany({
    where: { userId: auth.userId },
    orderBy: { weekKey: "desc" },
    take: MAX_WEEKS,
    select: { weekKey: true, answers: true },
  });

  const reviews: WeeklyReviewForPatterns[] = rows
    .map((r) => {
      // The `answers` column is a Json column; Prisma types it as
      // JsonValue. Narrow to the `Record<string, string|null>` we
      // expect — any drift is filtered out here rather than throwing.
      const raw = r.answers;
      if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
      const answers: Record<string, string | null> = {};
      for (const [key, value] of Object.entries(raw)) {
        if (typeof value === "string") answers[key] = value;
        else if (value === null) answers[key] = null;
        // Skip any other shape (numbers, nested objects) — the prompt
        // expects textual answers only.
      }
      const hasContent = Object.values(answers).some(
        (v) => typeof v === "string" && v.trim().length > 0,
      );
      if (!hasContent) return null;
      return { weekKey: r.weekKey, answers };
    })
    .filter((r): r is WeeklyReviewForPatterns => r !== null);

  if (reviews.length < MIN_WEEKS_FOR_SYNTHESIS) {
    return NextResponse.json(
      {
        error: "insufficient_reviews",
        have: reviews.length,
        need: MIN_WEEKS_FOR_SYNTHESIS,
      },
      { status: 409 },
    );
  }

  const userPrompt = buildPatternsUserPrompt(reviews);

  let result;
  try {
    result = await callClaude({
      userId: auth.userId,
      site: "patternSynthesis",
      systemPrompt: PATTERNS_SYSTEM_PROMPT,
      userPrompt,
      maxTokens: 1500,
      tools: [SYNTHESIZE_PATTERNS_TOOL],
      // No cache breakpoint: each user's weekly-review text is unique,
      // so there's no shared prefix to cache across calls.
      cacheBreakpoint: false,
    });
  } catch (err) {
    if (err instanceof ClaudeRateLimitError) {
      return NextResponse.json(
        { error: "rate_limited", retryAfterMs: err.retryAfterMs },
        {
          status: 429,
          headers: { "Retry-After": Math.ceil(err.retryAfterMs / 1000).toString() },
        },
      );
    }
    if (err instanceof ClaudeMissingKeyError) {
      return NextResponse.json({ error: "unavailable" }, { status: 503 });
    }
    console.warn("[synthesize] callClaude failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  if (!result.toolUse || result.toolUse.name !== "synthesize_patterns") {
    console.warn(
      "[synthesize] no tool_use; text length:",
      result.text.length,
      "preview:",
      result.text.slice(0, 200),
    );
    return NextResponse.json({ error: "upstream_no_tool_use" }, { status: 502 });
  }

  const parsed = synthesizedPatternsSchema.safeParse(result.toolUse.input);
  if (!parsed.success) {
    console.warn(
      "[synthesize] tool input failed zod validation",
      JSON.stringify({ issues: parsed.error.flatten(), rawInput: result.toolUse.input }, null, 2),
    );
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const generatedAt = new Date();
  const synthesis = parsed.data;
  await prisma.patternSynthesis.upsert({
    where: { userId: auth.userId },
    create: {
      userId: auth.userId,
      themes: synthesis.themes,
      tensions: synthesis.tensions,
      openings: synthesis.openings,
      sourceWeekCount: reviews.length,
      generatedAt,
    },
    update: {
      themes: synthesis.themes,
      tensions: synthesis.tensions,
      openings: synthesis.openings,
      sourceWeekCount: reviews.length,
      generatedAt,
    },
  });

  return NextResponse.json(
    buildEnvelope(auth, {
      synthesis,
      sourceWeekCount: reviews.length,
      generatedAt: generatedAt.toISOString(),
    }),
  );
}
