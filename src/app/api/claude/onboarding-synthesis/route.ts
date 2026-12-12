import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { callClaude, ClaudeMissingKeyError, ClaudeRateLimitError } from "@/lib/claude/client";
import { isSameOrigin } from "@/lib/csrf";
import { ONBOARDING_SYNTHESIS_PROMPT, ONBOARDING_SYNTHESIS_SYSTEM } from "@/lib/prompts/onboarding";
import {
  SYNTHESIZE_PROFILE_TOOL,
  synthesizedProfileSchema,
} from "@/lib/prompts/onboarding-synthesis";
import { onboardingConversationSchema } from "@/lib/schemas/onboarding";

/*
 * POST /api/claude/onboarding-synthesis (task 5.8)
 *
 * One-shot tool-use call (D8). Reads the persisted conversation
 * (passed in by the client — the route doesn't fetch from DB so the
 * user can edit the transcript before synthesizing if a future UI
 * surface allows it), composes the prompt, calls Opus (D15), and
 * returns the structured synthesized profile.
 *
 * Non-streaming per D9 — tool use isn't streamed; the JSON comes back
 * once. Opus model: this is rare (1 call per onboarding), one-shot,
 * highest-value — the cost differential vs Sonnet is negligible
 * relative to the user-facing impact of a thoughtful synthesis.
 *
 * Errors:
 *   - 400 validation        (body or tool-input fails Zod)
 *   - 401 unauthenticated
 *   - 403 forbidden         (CSRF mismatch)
 *   - 429 rate_limited
 *   - 502 upstream_no_tool_use   (model returned prose instead of tool)
 *   - 503 unavailable       (ANTHROPIC_API_KEY missing)
 *   - 500 internal
 */

export const runtime = "nodejs";

const bodySchema = z.object({
  // Client passes the conversation it just synthesized — typically the
  // same array the OnboardingConversation step has been editing. The
  // server doesn't load from DB so the client can preview a synthesis
  // mid-edit if a future UI ever wants that.
  conversation: onboardingConversationSchema.min(2),
});

function buildTranscript(conversation: z.infer<typeof onboardingConversationSchema>): string {
  return conversation
    .map((m) => `${m.role === "assistant" ? "Disciplina" : "User"}: ${m.text}`)
    .join("\n\n");
}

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

  const transcript = buildTranscript(input.data.conversation);

  let result;
  try {
    result = await callClaude({
      userId: auth.userId,
      site: "onboardingSynthesis",
      systemPrompt: ONBOARDING_SYNTHESIS_SYSTEM,
      userPrompt: ONBOARDING_SYNTHESIS_PROMPT(transcript),
      maxTokens: 2500,
      tools: [SYNTHESIZE_PROFILE_TOOL],
      // No cache breakpoint: each user has a unique transcript, so
      // there's no shared prefix to cache across calls.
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
    console.warn("[onboarding-synthesis] callClaude failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  if (!result.toolUse || result.toolUse.name !== "synthesize_profile") {
    console.warn(
      "[onboarding-synthesis] no tool_use; text length:",
      result.text.length,
      "preview:",
      result.text.slice(0, 200),
    );
    return NextResponse.json({ error: "upstream_no_tool_use" }, { status: 502 });
  }

  const parsed = synthesizedProfileSchema.safeParse(result.toolUse.input);
  if (!parsed.success) {
    // Same diagnostic pattern as new-identity-habits — log raw input
    // alongside zod issues so a tool-spec/zod drift is debuggable
    // from the dev server log without needing Sentry.
    console.warn(
      "[onboarding-synthesis] tool input failed zod validation",
      JSON.stringify({ issues: parsed.error.flatten(), rawInput: result.toolUse.input }, null, 2),
    );
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  return NextResponse.json(buildEnvelope(auth, { profile: parsed.data }));
}
