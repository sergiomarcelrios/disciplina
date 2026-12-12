"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { HabitDto } from "@/lib/schemas/api-today";

/*
 * SSE consumer for POST /api/claude/session-plan. Streams Claude's
 * text deltas into local state so the modal renders prose progressively.
 *
 * Status state machine:
 *   idle → streaming → done            (success path)
 *   idle → streaming → error           (network or stream-side error)
 *
 * Caller decides when to invoke `generate("generate")` (typically on
 * modal open when habit.sessionPlan is empty) or `generate("revise",
 * newContext)` (after user submits a context-update form).
 *
 * Plan text is held locally; the server persists the canonical version
 * to habit.sessionPlan on stream completion. Calling generate() resets
 * `plan` so the user sees the new stream from the start.
 *
 * Cleanup: in-flight reads are abortable. A new generate() call cancels
 * any prior stream before starting; consumer unmount aborts whatever
 * is in flight. Without this, an unmount mid-stream leaks an open read
 * loop and surfaces as ERR_INVALID_STATE later when the response body
 * is already locked / consumed by another reader path.
 */

export type SessionPlanStatus = "idle" | "streaming" | "done" | "error";

export interface UseSessionPlanReturn {
  plan: string;
  status: SessionPlanStatus;
  error: string | null;
  generate: (mode: "generate" | "revise", newContext?: string) => Promise<void>;
  /** For inline plan editing — replaces the local string outright. */
  setPlan: (next: string) => void;
}

export function useSessionPlan(habit: HabitDto): UseSessionPlanReturn {
  const [plan, setPlan] = useState<string>(habit.sessionPlan ?? "");
  const [status, setStatus] = useState<SessionPlanStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  // Latest in-flight controller. generate() aborts the prior one before
  // starting; the unmount effect below aborts whatever's still running.
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const generate = useCallback(
    async (mode: "generate" | "revise", newContext?: string) => {
      // Cancel any prior in-flight stream before starting a new one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setStatus("streaming");
      setError(null);
      setPlan("");

      let res: Response;
      try {
        res = await fetch("/api/claude/session-plan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            habitId: habit.id,
            mode,
            ...(mode === "revise" ? { newContext: newContext ?? "" } : {}),
          }),
          signal: controller.signal,
        });
      } catch (err) {
        // AbortError is the expected outcome of a cancellation — don't
        // surface as an error to the user. Only real network failures
        // should flip status to "error".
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

      // Parse SSE: each event is `key: value\n` lines, terminated by \n\n.
      // Buffer incomplete chunks across read() calls so events that
      // straddle network packets aren't lost.
      try {
        while (true) {
          const { done, value } = await reader.read();
          // Re-check after every async hop — abort might have fired while
          // the read promise was pending. Without this, state updates can
          // land after the consumer has unmounted.
          if (controller.signal.aborted) return;
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // Split into events; the trailing chunk (no \n\n yet) goes back
          // into the buffer for the next read.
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
                // data wasn't JSON — fall back to the literal string.
                message = data || message;
              }
              setError(message);
              setStatus("error");
            } else {
              // Default text data event — append to plan in-place.
              setPlan((prev) => prev + data);
            }
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setStatus("error");
        setError(err instanceof Error ? err.message : "stream interrupted");
      }
    },
    [habit.id],
  );

  return { plan, status, error, generate, setPlan };
}
