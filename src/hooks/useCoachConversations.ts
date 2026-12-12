"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import {
  coachConversationDetailSchema,
  coachConversationSummarySchema,
  type CoachConversationDetail,
  type CoachConversationSummary,
} from "@/lib/schemas/api-coach";
import { HttpError } from "./useIdentityMutations";

/*
 * TanStack Query hooks for /api/coach/conversations (task 6.3 client side).
 *
 * Three keys to keep straight:
 *   ["coach", "list"]            — sidebar list (used by useCoachConversations)
 *   ["coach", "detail", id]      — single conversation + messages (useCoachConversation)
 *   The streaming /api/claude/coach call invalidates ["coach", "list"]
 *   on each turn (via the modal's onTurnComplete) so the sidebar's
 *   lastMessageAt ordering refreshes.
 *
 * The streaming endpoint manages CoachMessage rows itself; these
 * hooks are for list/detail/delete only.
 */

export const COACH_LIST_QUERY_KEY = ["coach", "list"] as const;
export const coachDetailQueryKey = (id: string) => ["coach", "detail", id] as const;

const listResponseSchema = z.object({
  conversations: z.array(coachConversationSummarySchema),
});
const detailResponseSchema = z.object({
  conversation: coachConversationDetailSchema,
});
const createResponseSchema = z.object({
  conversation: coachConversationSummarySchema,
});

async function fetchList(): Promise<ApiEnvelope<{ conversations: CoachConversationSummary[] }>> {
  const res = await fetch("/api/coach/conversations");
  if (!res.ok) throw new HttpError(`GET /api/coach/conversations failed`, res.status, "");
  const env = (await res.json()) as ApiEnvelope<unknown>;
  return { ...env, data: listResponseSchema.parse(env.data) };
}

async function fetchDetail(
  id: string,
): Promise<ApiEnvelope<{ conversation: CoachConversationDetail }>> {
  const res = await fetch(`/api/coach/conversations/${id}`);
  if (!res.ok) throw new HttpError(`GET /api/coach/conversations/${id} failed`, res.status, "");
  const env = (await res.json()) as ApiEnvelope<unknown>;
  return { ...env, data: detailResponseSchema.parse(env.data) };
}

export function useCoachConversations() {
  return useQuery({
    queryKey: COACH_LIST_QUERY_KEY,
    queryFn: fetchList,
  });
}

export function useCoachConversation(id: string | undefined) {
  return useQuery({
    // Queries with `enabled: false` still need a stable key — when id
    // is undefined, the query is skipped, so the key shape is harmless.
    queryKey: coachDetailQueryKey(id ?? "__none__"),
    queryFn: () => fetchDetail(id as string),
    enabled: !!id,
  });
}

export function useCreateCoachConversation() {
  const qc = useQueryClient();
  return useMutation<
    ApiEnvelope<{ conversation: CoachConversationSummary }>,
    HttpError,
    { habitId?: string }
  >({
    mutationFn: async ({ habitId }) => {
      const res = await fetch("/api/coach/conversations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ habitId }),
      });
      if (!res.ok) throw new HttpError(`POST /api/coach/conversations failed`, res.status, "");
      const env = (await res.json()) as ApiEnvelope<unknown>;
      return { ...env, data: createResponseSchema.parse(env.data) };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: COACH_LIST_QUERY_KEY });
    },
  });
}

export function useDeleteCoachConversation() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ deleted: true }>, HttpError, { id: string }>({
    mutationFn: async ({ id }) => {
      const res = await fetch(`/api/coach/conversations/${id}`, { method: "DELETE" });
      if (!res.ok)
        throw new HttpError(`DELETE /api/coach/conversations/${id} failed`, res.status, "");
      const env = (await res.json()) as ApiEnvelope<unknown>;
      return env as ApiEnvelope<{ deleted: true }>;
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: COACH_LIST_QUERY_KEY });
      qc.removeQueries({ queryKey: coachDetailQueryKey(vars.id) });
    },
  });
}
