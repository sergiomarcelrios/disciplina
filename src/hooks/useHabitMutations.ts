"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import { habitDtoSchema, type HabitDto } from "@/lib/schemas/api-today";
import type { CreateHabitInput, UpdateHabitInput } from "@/lib/schemas/habit";
import { BECOMING_QUERY_KEY, TODAY_QUERY_KEY } from "./useToggleHabit";

/*
 * Habit lifecycle mutations: create / update / delete / pause / resume.
 *
 * No optimistic updates — habit lifecycle changes (rename, frequency
 * swap, identity reassignment) ripple through stats + filters + the
 * Becoming view (Phase 5) in ways that are hard to mirror client-side
 * without re-implementing the server's join + consistency math. The
 * latency is also forgiving: these are deliberate, modal-driven
 * actions, not the fast tap-to-toggle of the daily flow.
 *
 * Each mutation invalidates the today query on success so the next
 * read picks up the canonical state. When Phase 5 ships /api/becoming,
 * extend the invalidation list to include that key.
 */

const createResponseSchema = z.object({ habit: habitDtoSchema });
const deleteResponseSchema = z.object({ deleted: z.literal(true) });

type CreateResponse = z.infer<typeof createResponseSchema>;
type DeleteResponse = z.infer<typeof deleteResponseSchema>;

async function postJson<T>(
  url: string,
  body: unknown,
  parser: z.ZodSchema<T>,
  method: "POST" | "PATCH" | "DELETE" = "POST",
): Promise<ApiEnvelope<T>> {
  const init: RequestInit = {
    method,
    headers: { "content-type": "application/json" },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(`${method} ${url} failed: ${res.status}`);
  }
  const envelope = (await res.json()) as ApiEnvelope<unknown>;
  return { ...envelope, data: parser.parse(envelope.data) };
}

// ── Create ──────────────────────────────────────────────────────────────

export function useCreateHabit() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<CreateResponse>, Error, CreateHabitInput>({
    mutationFn: (input) => postJson("/api/habits", input, createResponseSchema, "POST"),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: TODAY_QUERY_KEY });
      qc.invalidateQueries({ queryKey: BECOMING_QUERY_KEY });
    },
  });
}

// ── Update ──────────────────────────────────────────────────────────────

interface UpdateVars {
  habitId: string;
  patch: UpdateHabitInput;
}

export function useUpdateHabit() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<CreateResponse>, Error, UpdateVars>({
    mutationFn: ({ habitId, patch }) =>
      postJson(`/api/habits/${habitId}`, patch, createResponseSchema, "PATCH"),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: TODAY_QUERY_KEY });
      qc.invalidateQueries({ queryKey: BECOMING_QUERY_KEY });
    },
  });
}

// ── Delete ──────────────────────────────────────────────────────────────

export function useDeleteHabit() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<DeleteResponse>, Error, { habitId: string }>({
    mutationFn: ({ habitId }) =>
      postJson(`/api/habits/${habitId}`, undefined, deleteResponseSchema, "DELETE"),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: TODAY_QUERY_KEY });
      qc.invalidateQueries({ queryKey: BECOMING_QUERY_KEY });
    },
  });
}

// ── Pause / Resume ──────────────────────────────────────────────────────

export function usePauseHabit() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<CreateResponse>, Error, { habitId: string }>({
    mutationFn: ({ habitId }) =>
      postJson(`/api/habits/${habitId}/pause`, {}, createResponseSchema, "POST"),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: TODAY_QUERY_KEY });
      qc.invalidateQueries({ queryKey: BECOMING_QUERY_KEY });
    },
  });
}

export function useResumeHabit() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<CreateResponse>, Error, { habitId: string }>({
    mutationFn: ({ habitId }) =>
      postJson(`/api/habits/${habitId}/resume`, {}, createResponseSchema, "POST"),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: TODAY_QUERY_KEY });
      qc.invalidateQueries({ queryKey: BECOMING_QUERY_KEY });
    },
  });
}

// Re-exported for callers that want the response type.
export type { HabitDto };
