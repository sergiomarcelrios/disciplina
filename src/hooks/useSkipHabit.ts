"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { ApiEnvelope } from "@/lib/api/envelope";
import type { FrictionReasonId } from "@/lib/constants/friction";
import { applySkipOptimistic } from "@/lib/log-actions";
import {
  logMutationResponseSchema,
  type LogMutationResponse,
} from "@/lib/schemas/api-log-mutation";
import type { TodayData } from "@/lib/schemas/api-today";
import { BECOMING_QUERY_KEY, TODAY_QUERY_KEY } from "./useToggleHabit";

/*
 * Skip a habit for today with a `FrictionReasonId`. Same optimistic-update
 * pattern as `useToggleHabit`. The reason narrowing happens at the Zod
 * boundary in `skipHabitSchema` server-side; here it's narrowed by type.
 */

type SkipVars = { habitId: string; reason: FrictionReasonId };
type SkipContext = { prev: ApiEnvelope<TodayData> | undefined };

export function useSkipHabit() {
  const qc = useQueryClient();

  return useMutation<ApiEnvelope<LogMutationResponse>, Error, SkipVars, SkipContext>({
    mutationFn: async ({ habitId, reason }) => {
      const res = await fetch(`/api/habits/${habitId}/skip`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) {
        throw new Error(`POST /api/habits/${habitId}/skip failed: ${res.status}`);
      }
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: logMutationResponseSchema.parse(envelope.data) };
    },
    onMutate: async ({ habitId, reason }) => {
      await qc.cancelQueries({ queryKey: TODAY_QUERY_KEY });
      const prev = qc.getQueryData<ApiEnvelope<TodayData>>(TODAY_QUERY_KEY);
      if (prev) {
        qc.setQueryData<ApiEnvelope<TodayData>>(TODAY_QUERY_KEY, {
          ...prev,
          data: {
            ...prev.data,
            logs: applySkipOptimistic(prev.data.logs, habitId, prev.todayKey, reason),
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
