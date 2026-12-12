import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { callClaude, ClaudeMissingKeyError, ClaudeRateLimitError } from "@/lib/claude/client";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import {
  SUGGEST_HABITS_TOOL,
  newIdentityHabitsResponseSchema,
  newIdentityHabitsSystemPrompt,
  newIdentityHabitsUserPrompt,
} from "@/lib/prompts/new-identity-habits";

/*
 * POST /api/claude/new-identity-habits (task 5.3)
 *
 * First D8 tool-use call site. Accepts:
 *   { identityName: string }
 *
 * Composes a system prompt (cached via cacheBreakpoint=true so the
 * input → review flow hits the same prefix) and a user prompt that
 * surfaces the user's existing identities + habits so Claude can avoid
 * duplicates. Calls callClaude non-streaming (D9 — tool use is not
 * streamed) with the suggest_habits tool. Validates Claude's tool
 * input through Zod as a belt-and-suspenders pass on top of
 * Anthropic's schema enforcement, then returns the habits in the D14
 * envelope.
 *
 * Errors mapped to HTTP:
 *   - 400 validation        (body shape OR Claude's tool input fails Zod)
 *   - 401 unauthenticated   (no session)
 *   - 403 forbidden         (CSRF mismatch)
 *   - 429 rate_limited      (per-route token bucket from limits.ts)
 *   - 502 upstream          (Claude returned no tool_use block; rare)
 *   - 503 unavailable       (ANTHROPIC_API_KEY missing — surfaces config)
 *   - 500 internal          (anything else, captured by Sentry)
 *
 * Why 502 for "no tool_use": the route did its job (called Claude with a
 * tool spec) but the upstream model returned an unexpected shape. 500
 * would conflate it with our bugs; 502 lets clients retry meaningfully.
 */

export const runtime = "nodejs";

const bodySchema = z.object({
  identityName: z.string().min(1).max(120),
});

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = bodySchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  // Pull the user's profile + existing identities + existing habit names
  // in parallel — three fan-out queries, all scoped by userId so there's
  // no cross-tenant leakage in the prompt. Habit name is the only field
  // we surface (avoids leaking why/howToStart text into a prompt that
  // returns to the same user — privacy-by-default for prompt content).
  const [profile, identities, habits] = await Promise.all([
    prisma.userProfile.findUnique({
      where: { userId: auth.userId },
      select: { coachingTone: true, coachingNote: true, narrative: true },
    }),
    prisma.identity.findMany({
      where: { userId: auth.userId },
      select: { name: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.habit.findMany({
      where: { userId: auth.userId },
      select: { name: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const systemPrompt = newIdentityHabitsSystemPrompt(profile);
  const userPrompt = newIdentityHabitsUserPrompt({
    identityName: input.data.identityName,
    existingIdentityNames: identities.map((i) => i.name),
    existingHabitNames: habits.map((h) => h.name),
    narrative: profile?.narrative ?? null,
  });

  let result;
  try {
    result = await callClaude({
      userId: auth.userId,
      site: "newIdentityHabits",
      systemPrompt,
      userPrompt,
      maxTokens: 2500,
      tools: [SUGGEST_HABITS_TOOL],
      cacheBreakpoint: true,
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
      // 503 surfaces "the service is misconfigured upstream" — clearer
      // than 500 for ops folks reading logs, and tells the UI not to
      // retry forever.
      Sentry.captureException(err);
      return NextResponse.json({ error: "unavailable" }, { status: 503 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  if (!result.toolUse || result.toolUse.name !== "suggest_habits") {
    Sentry.captureMessage("new-identity-habits: claude returned no tool_use block", {
      level: "warning",
      extra: { textLength: result.text.length },
    });
    return NextResponse.json({ error: "upstream_no_tool_use" }, { status: 502 });
  }

  const parsed = newIdentityHabitsResponseSchema.safeParse(result.toolUse.input);
  if (!parsed.success) {
    // Log to stdout in addition to Sentry so dev (and prod, until pino
    // structured logging lands) can see WHICH field rejected and the raw
    // shape Claude emitted. Without this, a 400 on a 26s roundtrip is
    // opaque — Sentry no-ops without DSN, and the Anthropic dashboard
    // doesn't show our zod issues.
    console.warn(
      "[new-identity-habits] tool input failed zod validation",
      JSON.stringify({ issues: parsed.error.flatten(), rawInput: result.toolUse.input }, null, 2),
    );
    Sentry.captureMessage("new-identity-habits: tool input failed zod validation", {
      level: "warning",
      extra: { issues: parsed.error.flatten() },
    });
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  return NextResponse.json(buildEnvelope(auth, { habits: parsed.data.habits }));
}
