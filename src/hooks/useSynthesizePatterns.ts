"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiEnvelope } from "@/lib/api/envelope";

/*
 * Mutation for POST /api/claude/synthesize (task 6.8). Triggers pattern
 * synthesis on the server, which upserts the user's single
 * `PatternSynthesis` row and returns the fresh synthesis. On success we
 * invalidate the `reflection` query so PatternsSection re-reads its
 * `patternSynthesis` from the canonical source — no local state drift.
 *
 * Errors mapped by the route:
 *   - 409 insufficient_reviews  → mutation throws; UI gates upstream,
 *     so this is a defensive fallback if state drifts between check
 *     and click.
 *   - 429 rate_limited          → mutation throws; UI surfaces "try again".
 *   - 502 upstream_no_tool_use  → mutation throws; rare but possible.
 *   - 400 validation            → mutation throws; invariant mismatch.
 */

export interface SynthesizePatternsResponse {
  synthesis: {
    themes: string[];
    tensions: string[];
    openings: string[];
  };
  sourceWeekCount: number;
  generatedAt: string;
}

async function postSynthesize(): Promise<SynthesizePatternsResponse> {
  const res = await fetch("/api/claude/synthesize", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    const err = new Error(
      typeof detail?.error === "string" ? detail.error : `synthesize failed (${res.status})`,
    );
    (err as Error & { status?: number; detail?: unknown }).status = res.status;
    (err as Error & { status?: number; detail?: unknown }).detail = detail;
    throw err;
  }
  const envelope = (await res.json()) as ApiEnvelope<SynthesizePatternsResponse>;
  return envelope.data;
}

export function useSynthesizePatterns() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: postSynthesize,
    onSuccess: () => {
      // The reflection query owns the canonical patternSynthesis — just
      // invalidate and let it refetch, rather than writing into the cache
      // directly. Keeps the reflection hook as single source of truth.
      void qc.invalidateQueries({ queryKey: ["reflection"] });
    },
  });
}
