"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import { HttpError } from "./useIdentityMutations";

/*
 * Save mutations for daily + weekly reviews (task 6.10).
 *
 * Both endpoints upsert on (userId, dateKey/weekKey) — same call
 * handles first save and edit-after-save. Hooks invalidate the
 * Reflection list query (key TBD in 6.15 page assembly) and the
 * single-review detail query so the surface refreshes after save.
 *
 * For now we only invalidate by a placeholder key; the Reflection
 * page (Phase 6.15) will define the real read paths and these hooks
 * extend their invalidation list at that point.
 */

export const REVIEWS_LIST_QUERY_KEY = ["reviews", "list"] as const;

const dailyReviewSchema = z.object({
  id: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ts: z.string().datetime({ offset: false }),
  didWell: z.string().nullable(),
  fellShort: z.string().nullable(),
  tomorrow: z.string().nullable(),
});

const weeklyReviewSchema = z.object({
  id: z.string().min(1),
  weekKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ts: z.string().datetime({ offset: false }),
  answers: z.record(z.string(), z.string()),
});

const dailyResponseSchema = z.object({ review: dailyReviewSchema });
const weeklyResponseSchema = z.object({ review: weeklyReviewSchema });

interface DailySaveVars {
  dateKey: string;
  didWell?: string | null;
  fellShort?: string | null;
  tomorrow?: string | null;
}

interface WeeklySaveVars {
  weekKey: string;
  answers: Record<string, string>;
}

export function useSaveDailyReview() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<z.infer<typeof dailyResponseSchema>>, HttpError, DailySaveVars>({
    mutationFn: async (vars) => {
      const res = await fetch("/api/reviews/daily", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(vars),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new HttpError(`POST /api/reviews/daily failed`, res.status, text);
      }
      const env = (await res.json()) as ApiEnvelope<unknown>;
      return { ...env, data: dailyResponseSchema.parse(env.data) };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: REVIEWS_LIST_QUERY_KEY });
    },
  });
}

export function useSaveWeeklyReview() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<z.infer<typeof weeklyResponseSchema>>, HttpError, WeeklySaveVars>({
    mutationFn: async (vars) => {
      const res = await fetch("/api/reviews/weekly", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(vars),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new HttpError(`POST /api/reviews/weekly failed`, res.status, text);
      }
      const env = (await res.json()) as ApiEnvelope<unknown>;
      return { ...env, data: weeklyResponseSchema.parse(env.data) };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: REVIEWS_LIST_QUERY_KEY });
    },
  });
}
