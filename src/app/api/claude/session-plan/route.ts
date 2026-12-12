import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAuthContext } from "@/lib/api/server";
import { toHabitDto } from "@/lib/api/today-data";
import { callClaude, ClaudeRateLimitError } from "@/lib/claude/client";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { sessionPlanSystemPrompt, sessionPlanUserPrompt } from "@/lib/prompts/session-plan";

/*
 * POST /api/claude/session-plan
 *
 * The first SSE-streaming AI route in the app. Accepts:
 *   { habitId: string, mode: "generate" | "revise", newContext?: string }
 *
 * Loads the habit (with identities for DTO + ownership) + the user's
 * profile (for coachingTone/coachingNote/narrative). Composes the
 * stable system prompt and the per-call user prompt via the prompt
 * module. Calls callClaude with stream:true and pipes deltas to the
 * client as SSE events:
 *
 *   data: <chunk>\n\n          ← one event per text delta
 *   event: done\ndata: ok\n\n  ← terminal event after persistence
 *
 * On stream completion (or any error after first chunks have flown),
 * persists the accumulated text to habit.sessionPlan inside a
 * try/finally so an aborted client doesn't lose a half-generated plan.
 *
 * The whole flow runs Node-only because callClaude reaches Prisma via
 * the logging wrapper.
 */

export const runtime = "nodejs";

const bodySchema = z.discriminatedUnion("mode", [
  z.object({
    habitId: z.string().min(1),
    mode: z.literal("generate"),
  }),
  z.object({
    habitId: z.string().min(1),
    mode: z.literal("revise"),
    newContext: z.string().min(1).max(2000),
  }),
]);

function sseEvent(line: string, event?: string): string {
  const eventLine = event ? `event: ${event}\n` : "";
  // SSE requires \n\n at end. We don't multi-line data here because
  // Claude text deltas are single-token slices that don't contain
  // newlines mid-token; if they ever do, we'd need to prefix each
  // sub-line with `data: `.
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

  // Load habit (ownership-checked) + profile in parallel. The habit
  // load uses the same include shape today-data uses so toHabitDto
  // can build the prompt-friendly shape.
  const [habitRow, profile] = await Promise.all([
    prisma.habit.findFirst({
      where: { id: input.data.habitId, userId: auth.userId },
      include: {
        identities: {
          include: { identity: true },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        },
      },
    }),
    prisma.userProfile.findUnique({ where: { userId: auth.userId } }),
  ]);
  if (!habitRow) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const habitDto = toHabitDto(habitRow);
  const systemPrompt = sessionPlanSystemPrompt(profile);
  const userPrompt = sessionPlanUserPrompt({
    habit: habitDto,
    narrative: profile?.narrative ?? null,
    ...(input.data.mode === "revise"
      ? {
          mode: "revise" as const,
          existingPlan: habitRow.sessionPlan ?? "",
          newContext: input.data.newContext,
        }
      : { mode: "generate" as const }),
  });

  // Get the streaming iterable. Rate-limit denial throws here before
  // any tokens are generated; we map to 429 with a Retry-After header
  // derived from retryAfterMs.
  let iter: AsyncIterable<string>;
  try {
    iter = await callClaude({
      userId: auth.userId,
      site: "sessionPlan",
      systemPrompt,
      userPrompt,
      maxTokens: 350,
      // D10 caching: Anthropic's 1024-token minimum probably won't be hit
      // for a single-habit session-plan prefix. Mark anyway — harmless
      // when too short, valuable if a future user has long context.
      cacheBreakpoint: true,
      stream: true,
    });
  } catch (err) {
    if (err instanceof ClaudeRateLimitError) {
      return NextResponse.json(
        { error: "rate_limited", retryAfterMs: err.retryAfterMs },
        {
          status: 429,
          headers: {
            "Retry-After": Math.ceil(err.retryAfterMs / 1000).toString(),
          },
        },
      );
    }
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  const encoder = new TextEncoder();
  const habitId = habitRow.id;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let accumulated = "";
      try {
        for await (const chunk of iter) {
          accumulated += chunk;
          controller.enqueue(encoder.encode(sseEvent(chunk)));
        }
        // Persist final plan. Empty-string write is intentional — if
        // Claude returns nothing (rare), we overwrite with empty so the
        // stale prior plan doesn't continue to render.
        await prisma.habit.update({
          where: { id: habitId },
          data: { sessionPlan: accumulated.trim() || null },
        });
        controller.enqueue(encoder.encode(sseEvent("ok", "done")));
      } catch (err) {
        Sentry.captureException(err);
        // Persist whatever we got so an aborted plan isn't lost.
        if (accumulated.trim()) {
          await prisma.habit
            .update({
              where: { id: habitId },
              data: { sessionPlan: accumulated.trim() },
            })
            .catch(() => {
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
      // Disable Vercel's auto-buffering for SSE; otherwise the proxy
      // batches chunks until the response closes, defeating streaming.
      "X-Accel-Buffering": "no",
    },
  });
}
