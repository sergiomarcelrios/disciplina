import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAuthContext } from "@/lib/api/server";
import {
  callClaudeMessages,
  ClaudeMissingKeyError,
  ClaudeRateLimitError,
} from "@/lib/claude/client";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { ONBOARDING_SYSTEM_PROMPT } from "@/lib/prompts/onboarding";
import {
  ONBOARDING_USER_TURN_CAP,
  onboardingConversationSchema,
  type OnboardingConversation,
  type OnboardingMessage,
} from "@/lib/schemas/onboarding";

/*
 * POST /api/claude/onboarding-turn (task 5.7)
 *
 * Multi-turn streaming endpoint for the onboarding interview.
 *
 * Request shape:
 *   { messages: [{ role, text, ts }] }
 *
 * The client owns the in-flight conversation (so it can render
 * optimistically) and submits the full transcript-so-far on every
 * turn. The server:
 *   1. Validates the array (Zod, max 50, max 15 user turns).
 *   2. Persists it into UserProfile.conversation BEFORE calling Claude
 *      so a refresh after a network failure still shows the user's
 *      latest message.
 *   3. Streams Claude's reply back as SSE chunks (same wire format
 *      as session-plan).
 *   4. On stream completion, appends the assistant reply to the
 *      persisted conversation so a reload shows it without re-asking.
 *
 * Caching: ONBOARDING_SYSTEM_PROMPT is stable across the entire
 * conversation; cacheBreakpoint=true so Anthropic's prompt cache
 * absorbs the prefill cost across all turns.
 */

export const runtime = "nodejs";

const bodySchema = z.object({
  messages: onboardingConversationSchema.min(1),
});

function sseEvent(line: string, event?: string): string {
  const eventLine = event ? `event: ${event}\n` : "";
  return `${eventLine}data: ${line}\n\n`;
}

function toAnthropicMessages(messages: OnboardingConversation) {
  // Anthropic alternates user/assistant. Drop any leading assistant
  // message (the hardcoded ONBOARDING_OPENING) so the conversation
  // starts with a user turn — required by the API.
  let trimmed = messages;
  if (trimmed.length > 0 && trimmed[0].role === "assistant") {
    trimmed = trimmed.slice(1);
  }
  return trimmed.map((m) => ({
    role: m.role,
    content: m.text,
  }));
}

function countUserTurns(messages: OnboardingConversation): number {
  return messages.filter((m) => m.role === "user").length;
}

async function persistConversation(userId: string, conversation: OnboardingMessage[]) {
  // Upsert: a fresh user has no profile row yet; an existing one gets
  // their conversation field overwritten. startedAt is set on the first
  // turn so we can compute "time spent in onboarding" later.
  await prisma.userProfile.upsert({
    where: { userId },
    create: {
      userId,
      conversation: conversation as unknown as object,
      startedAt: new Date(),
    },
    update: {
      conversation: conversation as unknown as object,
    },
  });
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

  const conversation = input.data.messages;
  if (countUserTurns(conversation) > ONBOARDING_USER_TURN_CAP) {
    // The UI is supposed to disable input + show wrap-up at this
    // count, so this 429-ish response is a server-side safety net.
    return NextResponse.json(
      { error: "turn_cap_reached", cap: ONBOARDING_USER_TURN_CAP },
      { status: 409 },
    );
  }

  // Persist the user-side of the turn BEFORE talking to Claude. If
  // the upstream call fails, the user's message is still saved so a
  // page reload shows it; without this, the message would only exist
  // in the client's in-memory state and be lost on refresh.
  try {
    await persistConversation(auth.userId, conversation);
  } catch (err) {
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  let iter: AsyncIterable<string>;
  try {
    iter = await callClaudeMessages({
      userId: auth.userId,
      site: "onboardingTurn",
      systemPrompt: ONBOARDING_SYSTEM_PROMPT,
      messages: toAnthropicMessages(conversation),
      maxTokens: 400,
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
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  const encoder = new TextEncoder();
  const userId = auth.userId;
  const messagesAtStart: OnboardingMessage[] = [...conversation];

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let accumulated = "";
      try {
        for await (const chunk of iter) {
          accumulated += chunk;
          controller.enqueue(encoder.encode(sseEvent(chunk)));
        }
        // Append the assistant reply + persist. This is the second
        // persistence call per turn — first was the user's message,
        // now is the model's reply. Both fail-soft (caught + logged).
        const assistantTurn: OnboardingMessage = {
          role: "assistant",
          text: accumulated.trim(),
          ts: Date.now(),
        };
        if (assistantTurn.text.length > 0) {
          await persistConversation(userId, [...messagesAtStart, assistantTurn]).catch((err) => {
            console.warn("[onboarding-turn] failed to persist assistant turn", err);
          });
        }
        controller.enqueue(encoder.encode(sseEvent("ok", "done")));
      } catch (err) {
        console.warn("[onboarding-turn] stream error", err);
        // Persist whatever the model managed to produce so an aborted
        // stream still leaves a partial reply in the transcript.
        if (accumulated.trim()) {
          await persistConversation(userId, [
            ...messagesAtStart,
            { role: "assistant", text: accumulated.trim(), ts: Date.now() },
          ]).catch(() => {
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
