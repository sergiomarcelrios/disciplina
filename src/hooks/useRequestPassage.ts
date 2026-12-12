"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/*
 * SSE consumer for POST /api/claude/passage (task 6.5). Mirrors
 * useSessionPlan's stream parsing + abort discipline — the same SSE
 * event shape (`data: <chunk>\n\n`, terminal `event: done`, error
 * event with JSON message), the same AbortController lifecycle, the
 * same decoder buffering across network packets.
 *
 * State machine:
 *   idle → streaming → done            (success)
 *   idle → streaming → error           (network or upstream error)
 *
 * Zero persistence — passages are ephemeral. A new `request()` call
 * aborts any prior stream and resets `passage` to the empty string so
 * the UI can cross-fade from the default wisdom to the incoming prose
 * without a stale tail.
 */

export type RequestPassageStatus = "idle" | "streaming" | "done" | "error";

export interface UseRequestPassageReturn {
  passage: string;
  status: RequestPassageStatus;
  error: string | null;
  request: () => Promise<void>;
  reset: () => void;
}

export function useRequestPassage(): UseRequestPassageReturn {
  const [passage, setPassage] = useState<string>("");
  const [status, setStatus] = useState<RequestPassageStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPassage("");
    setStatus("idle");
    setError(null);
  }, []);

  const request = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("streaming");
    setError(null);
    setPassage("");

    let res: Response;
    try {
      res = await fetch("/api/claude/passage", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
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
              const parsed = JSON.parse(data) as { message?: unknown };
              if (typeof parsed.message === "string") message = parsed.message;
            } catch {
              message = data || message;
            }
            setError(message);
            setStatus("error");
          } else {
            setPassage((prev) => prev + data);
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setStatus("error");
      setError(err instanceof Error ? err.message : "stream interrupted");
    }
  }, []);

  return { passage, status, error, request, reset };
}
