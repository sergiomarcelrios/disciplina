"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { CoachMessageDto } from "@/lib/schemas/api-coach";

/*
 * SSE consumer for POST /api/claude/coach.
 *
 * Differs from useOnboardingTurn in two ways worth understanding:
 *
 *   1. The `meta` event at the start of the stream carries a
 *      conversationId. For new conversations (no id sent in the
 *      request), this is how the client learns the freshly-minted
 *      id. For existing conversations, it echoes back the same id
 *      we sent — the parent uses it to invalidate the conversations
 *      list query so the sidebar reflects new lastMessageAt ordering.
 *
 *   2. The hook owns the local message list (in-flight transcript).
 *      A parent that re-opens a previously-saved conversation hands
 *      a `seedMessages` array (loaded from
 *      GET /api/coach/conversations/[id]) which becomes the initial
 *      messages.
 *
 * Cleanup pattern matches useSessionPlan / useOnboardingTurn —
 * AbortController per send, signal.aborted re-checked after every
 * reader.read() hop, consumer unmount aborts whatever's in flight.
 */

export type CoachStatus = "idle" | "sending" | "done" | "error";

export interface UseCoachStreamArgs {
  /** Existing conversation id when reopening; undefined for a fresh chat. */
  conversationId?: string;
  /** Optional habit-focus passed through on the first turn of a new convo. */
  habitId?: string;
  /** Initial transcript when reopening. */
  seedMessages?: CoachMessageDto[];
  /** Called on completion of each turn so the parent can invalidate caches. */
  onTurnComplete?: (conversationId: string) => void;
}

export interface UseCoachStreamReturn {
  messages: CoachMessageDto[];
  status: CoachStatus;
  error: string | null;
  /** Server-resolved id (echoed back on every turn). Undefined until first turn. */
  resolvedConversationId: string | undefined;
  send: (text: string) => Promise<void>;
  /** Reset the local thread (parent's "Start new conversation" affordance). */
  reset: () => void;
}

let placeholderCounter = 0;

export function useCoachStream({
  conversationId,
  habitId,
  seedMessages,
  onTurnComplete,
}: UseCoachStreamArgs): UseCoachStreamReturn {
  const [messages, setMessages] = useState<CoachMessageDto[]>(seedMessages ?? []);
  const [status, setStatus] = useState<CoachStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [resolvedConversationId, setResolvedConversationId] = useState<string | undefined>(
    conversationId,
  );
  const abortRef = useRef<AbortController | null>(null);
  // Latest snapshot of state — `send` uses these via ref so sequential
  // sends don't race on the closed-over state.
  const messagesRef = useRef(messages);
  const conversationIdRef = useRef(resolvedConversationId);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    conversationIdRef.current = resolvedConversationId;
  }, [resolvedConversationId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setStatus("idle");
    setError(null);
    setResolvedConversationId(undefined);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const userTurn: CoachMessageDto = {
        id: `local-user-${++placeholderCounter}`,
        role: "user",
        content: trimmed,
        ts: new Date().toISOString(),
      };
      const assistantPlaceholder: CoachMessageDto = {
        id: `local-assistant-${++placeholderCounter}`,
        role: "assistant",
        content: "",
        ts: new Date(Date.now() + 1).toISOString(),
      };
      setMessages([...messagesRef.current, userTurn, assistantPlaceholder]);
      setStatus("sending");
      setError(null);

      let res: Response;
      try {
        res = await fetch("/api/claude/coach", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            conversationId: conversationIdRef.current,
            habitId,
            userMessage: trimmed,
          }),
          signal: controller.signal,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        setStatus("error");
        setError(err instanceof Error ? err.message : "network error");
        return;
      }

      if (controller.signal.aborted) return;
      if (!res.ok || !res.body) {
        setStatus("error");
        setError(`request failed (${res.status})`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";
      let serverConversationId = conversationIdRef.current;

      const updateAssistant = () => {
        setMessages([
          ...messagesRef.current.slice(0, -1),
          { ...assistantPlaceholder, content: accumulated },
        ]);
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (controller.signal.aborted) return;
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const event of events) {
            if (!event.trim()) continue;
            let eventType: string | null = null;
            let data = "";
            for (const line of event.split("\n")) {
              if (line.startsWith("event: ")) eventType = line.slice(7).trim();
              else if (line.startsWith("data: ")) data += line.slice(6);
            }

            if (eventType === "meta") {
              try {
                const meta = JSON.parse(data) as { conversationId?: string };
                if (typeof meta.conversationId === "string") {
                  serverConversationId = meta.conversationId;
                  setResolvedConversationId(meta.conversationId);
                }
              } catch {
                // Malformed meta — ignore; subsequent text events still work.
              }
            } else if (eventType === "done") {
              setStatus("done");
              if (serverConversationId) onTurnComplete?.(serverConversationId);
            } else if (eventType === "error") {
              let message = "stream error";
              try {
                const parsed = JSON.parse(data);
                if (typeof parsed.message === "string") message = parsed.message;
              } catch {
                message = data || message;
              }
              setError(message);
              setStatus("error");
            } else {
              accumulated += data;
              updateAssistant();
            }
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setStatus("error");
        setError(err instanceof Error ? err.message : "stream interrupted");
      }
    },
    [habitId, onTurnComplete],
  );

  return {
    messages,
    status,
    error,
    resolvedConversationId,
    send,
    reset,
  };
}
