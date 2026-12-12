"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { ApiEnvelope } from "@/lib/api/envelope";
import { applyQuantityOptimistic } from "@/lib/log-actions";
import {
  logMutationResponseSchema,
  type LogMutationResponse,
} from "@/lib/schemas/api-log-mutation";
import type { TodayData } from "@/lib/schemas/api-today";
import { BECOMING_QUERY_KEY, TODAY_QUERY_KEY } from "./useToggleHabit";

/*
 * Set a quantity for a quantitative habit (or clear it with quantity=0).
 * Same optimistic pattern as the other two log mutations.
 */

type QuantityVars = { habitId: string; quantity: number };
type QuantityContext = { prev: ApiEnvelope<TodayData> | undefined };

export function useSetQuantity() {
  const qc = useQueryClient();

  return useMutation<ApiEnvelope<LogMutationResponse>, Error, QuantityVars, QuantityContext>({
    mutationFn: async ({ habitId, quantity }) => {
      const res = await fetch(`/api/habits/${habitId}/quantity`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ quantity }),
      });
      if (!res.ok) {
        throw new Error(`POST /api/habits/${habitId}/quantity failed: ${res.status}`);
      }
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: logMutationResponseSchema.parse(envelope.data) };
    },
    onMutate: async ({ habitId, quantity }) => {
      await qc.cancelQueries({ queryKey: TODAY_QUERY_KEY });
      const prev = qc.getQueryData<ApiEnvelope<TodayData>>(TODAY_QUERY_KEY);
      if (prev) {
        qc.setQueryData<ApiEnvelope<TodayData>>(TODAY_QUERY_KEY, {
          ...prev,
          data: {
            ...prev.data,
            logs: applyQuantityOptimistic(prev.data.logs, habitId, prev.todayKey, quantity),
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
