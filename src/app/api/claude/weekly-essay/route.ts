import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAuthContext } from "@/lib/api/server";
import { callClaude, ClaudeMissingKeyError, ClaudeRateLimitError } from "@/lib/claude/client";
import {
  composePracticeContext,
  composeWeekSnapshot,
  loadPracticeContextState,
} from "@/lib/claude/context";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { formatWeekLabel } from "@/lib/helpers/dates";
import { WEEKLY_ESSAY_SYSTEM_PROMPT, buildWeeklyEssayUserPrompt } from "@/lib/prompts/weekly-essay";

/*
 * POST /api/claude/weekly-essay (task 6.9)
 *
 * Streaming Sonnet essay (D9) for a named week. Body: { weekKey }.
 *
 * Composes:
 *   - practiceContext: composePracticeContext(state) — identities,
 *     habits, recent reviews, vitals. Stable-ish across a user's
 *     session, so cacheBreakpoint=true is set on the system prompt.
 *   - weekSnapshot: composeWeekSnapshot(state, weekKey) — per-week
 *     habit tallies, daily reviews, weekly review answers, protocol.
 *
 * Versioning (the main port-specific feature): the WeeklyEssay table
 * has (userId, weekKey, version) as its unique key. On stream
 * completion, we insert a new row with `version = MAX(version)+1`,
 * preserving every prior generation. UI shows the latest; archive
 * surfaces history (Session D).
 *
 * SSE shape identical to session-plan: `data: <chunk>`, terminal
 * `event: done`, error event carries a JSON `{message}` payload. The
 * client hook (useWeeklyEssayStream) decodes exactly that shape.
 */

export const runtime = "nodejs";

// weekKey is always "YYYY-MM-DD" (ISO Monday); enforce at the edge.
const bodySchema = z.object({
  weekKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "weekKey must be YYYY-MM-DD"),
});

function sseEvent(line: string, event?: string): string {
  const eventLine = event ? `event: ${event}\n` : "";
  return `${eventLine}data: ${line}\n\n`;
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
  const weekKey = input.data.weekKey;

  const now = new Date();
  const state = await loadPracticeContextState(auth.userId, now, auth.timezone);
  const practiceContext = composePracticeContext(state, { now, tz: auth.timezone });
  const snapshot = composeWeekSnapshot(state, weekKey, now, auth.timezone);
  const weekLabel = formatWeekLabel(weekKey);
  const userPrompt = buildWeeklyEssayUserPrompt({ practiceContext, snapshot, weekLabel });

  let iter: AsyncIterable<string>;
  try {
    iter = await callClaude({
      userId: auth.userId,
      site: "weeklyEssay",
      systemPrompt: WEEKLY_ESSAY_SYSTEM_PROMPT,
      userPrompt,
      // 300-500 words target; a little headroom for model variance.
      maxTokens: 1500,
      // System prompt is identical across users + calls — always cache-
      // worthy on the rare hot-reload case within the 5-minute TTL.
      cacheBreakpoint: true,
      stream: true,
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
    console.warn("[weekly-essay] callClaude failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  const encoder = new TextEncoder();
  const capturedUserId = auth.userId;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let accumulated = "";
      try {
        for await (const chunk of iter) {
          accumulated += chunk;
          controller.enqueue(encoder.encode(sseEvent(chunk)));
        }
        const text = accumulated.trim();
        if (text.length > 0) {
          await persistEssay(capturedUserId, weekKey, text);
        }
        controller.enqueue(encoder.encode(sseEvent("ok", "done")));
      } catch (err) {
        console.warn("[weekly-essay] stream error", err);
        // Persist whatever text we captured before the error. Losing
        // an aborted essay is worse than surfacing a possibly-partial
        // version the user can see + regenerate.
        const text = accumulated.trim();
        if (text.length > 0) {
          await persistEssay(capturedUserId, weekKey, text).catch(() => {
            // Best-effort — already in error path.
          });
        }
        controller.enqueue(
          encoder.encode(
            sseEvent(
              JSON.stringify({ message: err instanceof Error ? err.message : String(err) }),
              "error",
            ),
          ),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * Insert a new WeeklyEssay row with `version = MAX(version)+1`. Lookup
 * + insert are intentionally NOT wrapped in a transaction — the
 * @@unique([userId, weekKey, version]) constraint catches a concurrent
 * double-submit as a Prisma `P2002` error, and the retry we do at that
 * point (max 3 attempts) keeps the write correct without the lock
 * contention a serializable transaction would cost us.
 */
async function persistEssay(userId: string, weekKey: string, text: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const latest = await prisma.weeklyEssay.findFirst({
      where: { userId, weekKey },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const nextVersion = (latest?.version ?? 0) + 1;
    try {
      await prisma.weeklyEssay.create({
        data: { userId, weekKey, text, version: nextVersion },
      });
      return;
    } catch (err) {
      // P2002 unique_violation → concurrent writer beat us to this
      // version slot. Recompute and retry. Any other error is
      // unexpected and bubbles up so the caller can log it.
      const code = (err as { code?: string }).code;
      if (code !== "P2002") throw err;
    }
  }
  throw new Error("weekly-essay: unable to persist after 3 version retries");
}
