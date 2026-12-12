"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

/*
 * SSE consumer for POST /api/claude/weekly-essay (task 6.9). Mirrors the
 * abort discipline + parser in useSessionPlan / useRequestPassage. On
 * stream completion we invalidate the `reflection` query so the UI
 * re-reads the persisted essay (now at a bumped version).
 *
 * Status:
 *   idle → streaming → done         (success; reflection query refetches)
 *   idle → streaming → error        (network or stream error)
 *
 * The hook owns the live `essay` string. Once `done` lands, parent
 * typically switches from the live string to the persisted reflection
 * row (they should match, but the persisted one carries the version
 * number the archive surface cares about).
 */

export type WeeklyEssayStatus = "idle" | "streaming" | "done" | "error";

export interface UseWeeklyEssayStreamReturn {
  essay: string;
  status: WeeklyEssayStatus;
  error: string | null;
  generate: () => Promise<void>;
  reset: () => void;
}

export function useWeeklyEssayStream(weekKey: string): UseWeeklyEssayStreamReturn {
  const qc = useQueryClient();
  const [essay, setEssay] = useState<string>("");
  const [status, setStatus] = useState<WeeklyEssayStatus>("idle");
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
    setEssay("");
    setStatus("idle");
    setError(null);
  }, []);

  const generate = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("streaming");
    setError(null);
    setEssay("");

    let res: Response;
    try {
      res = await fetch("/api/claude/weekly-essay", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ weekKey }),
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
            // Persisted essay lands in the reflection payload at a
            // bumped version — re-read so the archive (Session D) sees
            // the fresh row.
            void qc.invalidateQueries({ queryKey: ["reflection"] });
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
            setEssay((prev) => prev + data);
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setStatus("error");
      setError(err instanceof Error ? err.message : "stream interrupted");
    }
  }, [weekKey, qc]);

  return { essay, status, error, generate, reset };
}
