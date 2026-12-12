"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { OnboardingMessage } from "@/lib/schemas/onboarding";

/*
 * SSE consumer for POST /api/claude/onboarding-turn.
 *
 * Unlike useSessionPlan (which holds a single string of accumulated
 * text), this hook works with a *list* of messages — appending the
 * user's input optimistically, then streaming Claude's reply into a
 * placeholder assistant message that grows as chunks arrive.
 *
 * Conversation is held by the caller (OnboardingFlow) — the hook
 * receives the current array via `messages` and emits updates via
 * `setMessages`. Owning state in the caller lets the page-level
 * SSR-prefetch path hydrate from a persisted conversation, and lets
 * "start over" reset cleanly without going through the hook.
 *
 * Cleanup pattern mirrors useSessionPlan: AbortController per send,
 * canceled by a fresh send or by consumer unmount; signal.aborted
 * re-checked after every reader.read() hop so post-unmount state
 * updates don't fire.
 */

export type OnboardingStatus = "idle" | "sending" | "done" | "error";

export interface UseOnboardingTurnArgs {
  messages: OnboardingMessage[];
  setMessages: (next: OnboardingMessage[]) => void;
}

export interface UseOnboardingTurnReturn {
  status: OnboardingStatus;
  error: string | null;
  /** Append a user message + stream the assistant reply. */
  send: (text: string) => Promise<void>;
}

export function useOnboardingTurn({
  messages,
  setMessages,
}: UseOnboardingTurnArgs): UseOnboardingTurnReturn {
  const [status, setStatus] = useState<OnboardingStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // Latest snapshot of messages — `send` is rebuilt every render but
  // the in-flight stream needs the snapshot at send-time, so we close
  // over a ref instead. Without this, sequential sends would race.
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      // Cancel any prior in-flight stream before starting a new one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const userTurn: OnboardingMessage = { role: "user", text: trimmed, ts: Date.now() };
      const assistantPlaceholder: OnboardingMessage = {
        role: "assistant",
        text: "",
        ts: Date.now() + 1,
      };
      const baseMessages = [...messagesRef.current, userTurn];
      // Optimistically render the user turn + an empty assistant
      // placeholder. The placeholder grows as deltas arrive.
      setMessages([...baseMessages, assistantPlaceholder]);
      setStatus("sending");
      setError(null);

      let res: Response;
      try {
        res = await fetch("/api/claude/onboarding-turn", {
          method: "POST",
          headers: { "content-type": "application/json" },
          // Server expects the array WITHOUT the assistant placeholder.
          body: JSON.stringify({ messages: baseMessages }),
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

      const updateAssistant = () => {
        // Mutate-friendly: rebuild the array with the latest assistant text.
        setMessages([...baseMessages, { ...assistantPlaceholder, text: accumulated }]);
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

            if (eventType === "done") {
              setStatus("done");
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
    [setMessages],
  );

  return { status, error, send };
}
