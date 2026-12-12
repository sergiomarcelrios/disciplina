import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { callClaude, ClaudeMissingKeyError, ClaudeRateLimitError } from "@/lib/claude/client";
import { STACK_GOAL_IDS } from "@/lib/constants/stack";
import { isSameOrigin } from "@/lib/csrf";
import { getLatestBloodwork } from "@/lib/db/bloodwork";
import {
  DESIGN_STACK_TOOL,
  stackDesignResponseSchema,
  stackDesignSystemPrompt,
  stackDesignUserPrompt,
} from "@/lib/prompts/stack-design";

/*
 * POST /api/claude/stack-design (task 9.4)
 *
 * Tool-use call: takes { goals: string[] }, returns a validated
 * { disclaimer, supplements } payload. Does NOT persist — the client
 * accepts or regenerates before we write a row (9.4's "review step").
 *
 * Bloodwork is server-sourced from the authenticated user's latest
 * Bloodwork row — we don't trust client-supplied bloodwork because it
 * shapes the prompt, and a stale client could silently ask for a stack
 * designed against outdated values.
 */

export const runtime = "nodejs";

const goalEnum = z.enum(STACK_GOAL_IDS as [string, ...string[]]);

const bodySchema = z.object({
  goals: z.array(goalEnum).min(1).max(STACK_GOAL_IDS.length),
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
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const latestBloodwork = await getLatestBloodwork(auth.userId);

  let result;
  try {
    result = await callClaude({
      userId: auth.userId,
      site: "stackDesign",
      systemPrompt: stackDesignSystemPrompt(),
      userPrompt: stackDesignUserPrompt({
        goalIds: parsed.data.goals,
        bloodworkValues: latestBloodwork?.values,
      }),
      maxTokens: 2500,
      tools: [DESIGN_STACK_TOOL],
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
      Sentry.captureException(err);
      return NextResponse.json({ error: "unavailable" }, { status: 503 });
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  if (!result.toolUse || result.toolUse.name !== "design_stack") {
    Sentry.captureMessage("stack-design: claude returned no tool_use block", {
      level: "warning",
      extra: { textLength: result.text.length },
    });
    return NextResponse.json({ error: "upstream_no_tool_use" }, { status: 502 });
  }

  const output = stackDesignResponseSchema.safeParse(result.toolUse.input);
  if (!output.success) {
    console.warn(
      "[stack-design] tool input failed zod validation",
      JSON.stringify({ issues: output.error.flatten(), rawInput: result.toolUse.input }, null, 2),
    );
    Sentry.captureMessage("stack-design: tool input failed zod validation", {
      level: "warning",
      extra: { issues: output.error.flatten() },
    });
    return NextResponse.json(
      { error: "validation", details: output.error.flatten() },
      { status: 400 },
    );
  }

  return NextResponse.json(
    buildEnvelope(auth, {
      goals: parsed.data.goals,
      disclaimer: output.data.disclaimer,
      supplements: output.data.supplements,
      bloodworkUsed: !!latestBloodwork && Object.keys(latestBloodwork.values).length > 0,
    }),
  );
}
