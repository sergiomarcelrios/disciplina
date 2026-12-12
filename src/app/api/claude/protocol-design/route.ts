import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { callClaude, ClaudeMissingKeyError, ClaudeRateLimitError } from "@/lib/claude/client";
import { PROTOCOL_TYPE_IDS } from "@/lib/constants/protocol";
import { isSameOrigin } from "@/lib/csrf";
import {
  DESIGN_PROTOCOL_TOOL,
  protocolDesignResponseSchema,
  protocolDesignSystemPrompt,
  protocolDesignUserPrompt,
} from "@/lib/prompts/protocol-design";

/*
 * POST /api/claude/protocol-design (task 9.6)
 *
 * Tool-use design call. Does not persist — the client adopts via
 * POST /api/protocol after review, or redesigns in place.
 */

export const runtime = "nodejs";

const typeEnum = z.enum(PROTOCOL_TYPE_IDS as [string, ...string[]]);

const bodySchema = z.object({
  typeId: typeEnum,
  durationDays: z.number().int().min(1).max(365),
  situation: z.string().max(2000).default(""),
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

  let result;
  try {
    result = await callClaude({
      userId: auth.userId,
      site: "protocolDesign",
      systemPrompt: protocolDesignSystemPrompt(),
      userPrompt: protocolDesignUserPrompt({
        typeId: parsed.data.typeId,
        durationDays: parsed.data.durationDays,
        situation: parsed.data.situation,
      }),
      maxTokens: 3000,
      tools: [DESIGN_PROTOCOL_TOOL],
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

  if (!result.toolUse || result.toolUse.name !== "design_protocol") {
    Sentry.captureMessage("protocol-design: claude returned no tool_use block", {
      level: "warning",
      extra: { textLength: result.text.length },
    });
    return NextResponse.json({ error: "upstream_no_tool_use" }, { status: 502 });
  }

  const output = protocolDesignResponseSchema.safeParse(result.toolUse.input);
  if (!output.success) {
    console.warn(
      "[protocol-design] tool input failed zod validation",
      JSON.stringify({ issues: output.error.flatten(), rawInput: result.toolUse.input }, null, 2),
    );
    Sentry.captureMessage("protocol-design: tool input failed zod validation", {
      level: "warning",
      extra: { issues: output.error.flatten() },
    });
    return NextResponse.json(
      { error: "validation", details: output.error.flatten() },
      { status: 400 },
    );
  }

  return NextResponse.json(buildEnvelope(auth, { design: output.data }));
}
