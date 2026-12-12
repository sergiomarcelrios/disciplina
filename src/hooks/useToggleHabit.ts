"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { ApiEnvelope } from "@/lib/api/envelope";
import { applyToggleOptimistic } from "@/lib/log-actions";
import {
  logMutationResponseSchema,
  type LogMutationResponse,
} from "@/lib/schemas/api-log-mutation";
import type { TodayData } from "@/lib/schemas/api-today";

/*
 * Toggle a habit's completion for today, with an optimistic cache update
 * against the `['today']` query.
 *
 * Pattern (per docs/design/api-conventions.md §"Mutations + optimistic
 * updates"): cancelQueries → snapshot → setQueryData → return rollback ctx.
 * On error: restore from snapshot. On settle: invalidate so the cache
 * picks up the canonical server state (which substitutes our placeholder
 * `id` with the real one).
 *
 * The pure transform lives in `applyToggleOptimistic` so its decision
 * logic can be unit-tested without React.
 */

export const TODAY_QUERY_KEY = ["today"] as const;
// Becoming consumes the same logs (for 30d consistency) + habits + identities,
// so any mutation that touches those must invalidate this key alongside today's.
export const BECOMING_QUERY_KEY = ["becoming"] as const;

type ToggleVars = { habitId: string };
type ToggleContext = { prev: ApiEnvelope<TodayData> | undefined };

export function useToggleHabit() {
  const qc = useQueryClient();

  return useMutation<ApiEnvelope<LogMutationResponse>, Error, ToggleVars, ToggleContext>({
    mutationFn: async ({ habitId }) => {
      const res = await fetch(`/api/habits/${habitId}/toggle`, {
        method: "POST",
        headers: { "content-type": "application/json" },
      });
      if (!res.ok) {
        throw new Error(`POST /api/habits/${habitId}/toggle failed: ${res.status}`);
      }
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: logMutationResponseSchema.parse(envelope.data) };
    },
    onMutate: async ({ habitId }) => {
      await qc.cancelQueries({ queryKey: TODAY_QUERY_KEY });
      const prev = qc.getQueryData<ApiEnvelope<TodayData>>(TODAY_QUERY_KEY);
      if (prev) {
        qc.setQueryData<ApiEnvelope<TodayData>>(TODAY_QUERY_KEY, {
          ...prev,
          data: {
            ...prev.data,
            logs: applyToggleOptimistic(prev.data.logs, habitId, prev.todayKey),
          },
        });
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(TODAY_QUERY_KEY, ctx.prev);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: TODAY_QUERY_KEY });
      qc.invalidateQueries({ queryKey: BECOMING_QUERY_KEY });
    },
  });
}
