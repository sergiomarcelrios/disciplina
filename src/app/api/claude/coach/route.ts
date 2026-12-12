import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAuthContext } from "@/lib/api/server";
import { buildPracticeContext } from "@/lib/claude/context";
import {
  callClaudeMessages,
  ClaudeMissingKeyError,
  ClaudeRateLimitError,
} from "@/lib/claude/client";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { buildCoachSystemPrompt } from "@/lib/prompts/coach";

/*
 * POST /api/claude/coach (task 6.1)
 *
 * Persistent, streaming coach turn. Two flow paths:
 *
 *   1. New conversation (`conversationId` absent):
 *      - Create a CoachConversation row (`focusHabitId`, `lastMessageAt`).
 *      - No prior messages, no summary.
 *      - Emit `event: meta` with the new conversationId so the client
 *        can wire follow-up turns.
 *
 *   2. Existing conversation (`conversationId` present):
 *      - Verify ownership.
 *      - Load last 10 CoachMessage rows + the rolling summary.
 *      - Use them as context.
 *
 * In both cases:
 *   - Persist the user message BEFORE talking to Claude (so a network
 *     failure doesn't lose input — the same pattern as onboarding-turn).
 *   - Stream the assistant reply back as SSE.
 *   - On stream completion, persist the assistant message + bump
 *     conversation.lastMessageAt.
 *
 * D10 prompt caching: `cacheBreakpoint: true` on the system prompt.
 * The prompt's stable prefix (COACH_BASE_SYSTEM_PROMPT + practice
 * context) hits the cache across every turn within the 5-minute TTL.
 */

export const runtime = "nodejs";

const bodySchema = z.object({
  conversationId: z.string().min(1).optional(),
  habitId: z.string().min(1).optional(),
  userMessage: z.string().min(1).max(4000),
});

const RECENT_WINDOW_MESSAGES = 10;

function sseEvent(data: string, event?: string): string {
  const eventLine = event ? `event: ${event}\n` : "";
  return `${eventLine}data: ${data}\n\n`;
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

  // ── Resolve conversation: load existing OR create new ─────────────
  let conversationId: string;
  let summary: string | null = null;
  let priorMessages: { role: "user" | "assistant"; content: string }[] = [];

  if (input.data.conversationId) {
    const existing = await prisma.coachConversation.findFirst({
      where: { id: input.data.conversationId, userId: auth.userId },
      select: { id: true, summary: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    conversationId = existing.id;
    summary = existing.summary;

    const recent = await prisma.coachMessage.findMany({
      where: { conversationId: existing.id },
      orderBy: { ts: "desc" },
      take: RECENT_WINDOW_MESSAGES,
      select: { role: true, content: true },
    });
    // Reverse to chronological order (oldest → newest) before sending
    // to Anthropic — they expect ordered turns.
    priorMessages = recent.reverse().map((m) => ({ role: m.role, content: m.content }));
  } else {
    const created = await prisma.coachConversation.create({
      data: {
        userId: auth.userId,
        focusHabitId: input.data.habitId ?? null,
        lastMessageAt: new Date(),
      },
      select: { id: true },
    });
    conversationId = created.id;
  }

  // ── Persist the user message BEFORE the upstream call ────────────
  const userTurnTs = new Date();
  try {
    await prisma.coachMessage.create({
      data: {
        conversationId,
        role: "user",
        content: input.data.userMessage,
        ts: userTurnTs,
      },
    });
  } catch (err) {
    console.warn("[coach] failed to persist user turn", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  // ── Build the system prompt ───────────────────────────────────────
  const practiceContext = await buildPracticeContext(
    auth.userId,
    input.data.habitId,
    new Date(),
    auth.timezone,
  );
  const systemPrompt = buildCoachSystemPrompt({ practiceContext, summary });

  // ── Open the streaming Claude call ────────────────────────────────
  let iter: AsyncIterable<string>;
  try {
    iter = await callClaudeMessages({
      userId: auth.userId,
      site: "coach",
      systemPrompt,
      messages: [...priorMessages, { role: "user" as const, content: input.data.userMessage }],
      maxTokens: 600,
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
    console.warn("[coach] callClaude failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  const encoder = new TextEncoder();
  const capturedConversationId = conversationId;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Emit the conversationId first so the client can wire follow-up
      // turns (especially important for new conversations — without
      // this, the client would have to refetch the conversations list).
      controller.enqueue(
        encoder.encode(
          sseEvent(JSON.stringify({ conversationId: capturedConversationId }), "meta"),
        ),
      );

      let accumulated = "";
      try {
        for await (const chunk of iter) {
          accumulated += chunk;
          controller.enqueue(encoder.encode(sseEvent(chunk)));
        }
        // Persist the assistant reply + bump lastMessageAt.
        const assistantTs = new Date();
        if (accumulated.trim().length > 0) {
          await prisma.coachMessage
            .create({
              data: {
                conversationId: capturedConversationId,
                role: "assistant",
                content: accumulated.trim(),
                ts: assistantTs,
              },
            })
            .catch((err) => {
              console.warn("[coach] failed to persist assistant turn", err);
            });
        }
        await prisma.coachConversation
          .update({
            where: { id: capturedConversationId },
            data: { lastMessageAt: assistantTs },
          })
          .catch((err) => {
            console.warn("[coach] failed to bump lastMessageAt", err);
          });
        controller.enqueue(encoder.encode(sseEvent("ok", "done")));
      } catch (err) {
        console.warn("[coach] stream error", err);
        // Persist the partial assistant reply so an aborted stream
        // doesn't lose work.
        if (accumulated.trim().length > 0) {
          await prisma.coachMessage
            .create({
              data: {
                conversationId: capturedConversationId,
                role: "assistant",
                content: accumulated.trim(),
                ts: new Date(),
              },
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
      "X-Accel-Buffering": "no",
    },
  });
}
