import { NextResponse } from "next/server";

import { requireAuthContext } from "@/lib/api/server";
import { callClaude, ClaudeMissingKeyError, ClaudeRateLimitError } from "@/lib/claude/client";
import { loadPracticeContextState } from "@/lib/claude/context";
import { deriveSituation } from "@/lib/constants/wisdom";
import { isSameOrigin } from "@/lib/csrf";
import { consistency } from "@/lib/helpers/consistency";
import type { LogLookup } from "@/lib/helpers/types";
import type { LogForContext } from "@/lib/claude/context";
import { PASSAGE_SYSTEM_PROMPT, buildPassageUserPrompt } from "@/lib/prompts/passage";

/*
 * POST /api/claude/passage (task 6.5)
 *
 * Streaming Haiku (D15) passage-for-today. No body required — everything
 * the prompt needs is derivable server-side from the user's practice
 * context. Zero persistence: passages are ephemeral by design; the
 * default wisdom library (6.6) is always present as a stable fallback.
 *
 * Situation tag is derived from the user's active-habit count + mean 7d
 * consistency (`deriveSituation`). The same tag drives which wisdom pool
 * the UI shows as default, so the Haiku prompt and the library picker
 * agree on what "the moment" is.
 *
 * SSE shape matches session-plan exactly — `data: <chunk>` per delta,
 * terminal `event: done` on success, `event: error` on upstream failure.
 * No `meta` event needed (no conversation id to echo).
 */

export const runtime = "nodejs";

function sseEvent(line: string, event?: string): string {
  const eventLine = event ? `event: ${event}\n` : "";
  return `${eventLine}data: ${line}\n\n`;
}

function buildLogLookup(logs: readonly LogForContext[]): LogLookup {
  const map = new Map<string, LogForContext>();
  for (const l of logs) map.set(`${l.habitId}_${l.dateKey}`, l);
  return (habitId, dateKey) => map.get(`${habitId}_${dateKey}`);
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  // State carries identities, habits, and a 30d log window — enough for
  // identity + habit names AND a 7d consistency mean. No DB round-trip
  // beyond this one loader.
  const now = new Date();
  const state = await loadPracticeContextState(auth.userId, now, auth.timezone);
  const activeHabits = state.habits.filter((h) => !h.pausedAt);

  // Mean 7d consistency across active habits. Uses the same `consistency`
  // helper as the UI so the situation derivation is single-source.
  const lookup = buildLogLookup(state.logs);
  const avg7d =
    activeHabits.length === 0
      ? 0
      : activeHabits
          .map((h) => consistency(h, lookup, 7, auth.timezone, now).pct)
          .reduce((a, b) => a + b, 0) / activeHabits.length;

  const situation = deriveSituation({
    activeHabitCount: activeHabits.length,
    avg7dConsistency: avg7d,
  });

  const userPrompt = buildPassageUserPrompt({
    identities: state.identities.map((i) => i.name),
    activeHabits: activeHabits.map((h) => h.name),
    situation,
  });

  let iter: AsyncIterable<string>;
  try {
    iter = await callClaude({
      userId: auth.userId,
      site: "passage",
      systemPrompt: PASSAGE_SYSTEM_PROMPT,
      userPrompt,
      maxTokens: 300,
      // D10: the system prompt is identical across every user + every
      // call. Cheap cache hit once past the 1024-token floor is unlikely
      // here (too short), but harmless to mark.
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
    console.warn("[passage] callClaude failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of iter) {
          controller.enqueue(encoder.encode(sseEvent(chunk)));
        }
        controller.enqueue(encoder.encode(sseEvent("ok", "done")));
      } catch (err) {
        console.warn("[passage] stream error", err);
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
