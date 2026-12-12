"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import { identityRowDtoSchema, type IdentityRowDto } from "@/lib/schemas/api-identity";
import {
  newIdentityHabitsResponseSchema,
  type HabitSuggestion,
} from "@/lib/prompts/new-identity-habits";
import { BECOMING_QUERY_KEY, TODAY_QUERY_KEY } from "./useToggleHabit";

/*
 * Identity-side mutations:
 *   - useCreateIdentity   → POST /api/identities (5.1)
 *   - useNewIdentityHabits → POST /api/claude/new-identity-habits (5.3)
 *
 * The AI-suggestion mutation is a *suggest-only* call — it doesn't
 * write anything; the modal (5.4) takes the suggestions, optionally
 * lets the user prune, then commits both the identity AND the habits
 * via separate mutations (createIdentity + createHabit per chosen).
 *
 * Kept separate from useHabitMutations to keep each domain's hooks
 * cohesive — habit-on-identity-creation is composition at the modal
 * level, not a single bundled mutation, so the user can recover from
 * partial failure (identity created, habit creation fails) by retrying
 * just the failed leg.
 */

const createResponseSchema = z.object({ identity: identityRowDtoSchema });
type CreateResponse = z.infer<typeof createResponseSchema>;

const suggestionsResponseSchema = newIdentityHabitsResponseSchema;
type SuggestionsResponse = z.infer<typeof suggestionsResponseSchema>;

async function postJson<T>(
  url: string,
  body: unknown,
  parser: z.ZodSchema<T>,
): Promise<ApiEnvelope<T>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    // Try to surface the server's error code for callers that want to
    // distinguish 429 / 503 / 502 from generic failure (the AI suggestion
    // call has multiple meaningful upstream-error states).
    const text = await res.text().catch(() => "");
    throw new HttpError(`POST ${url} failed: ${res.status}`, res.status, text);
  }
  const envelope = (await res.json()) as ApiEnvelope<unknown>;
  return { ...envelope, data: parser.parse(envelope.data) };
}

/** Carries the HTTP status so consumers can branch on rate-limit / upstream errors. */
export class HttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly bodyText: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

// ── Create identity ─────────────────────────────────────────────────────

export function useCreateIdentity() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<CreateResponse>, HttpError, { name: string }>({
    mutationFn: ({ name }) => postJson("/api/identities", { name }, createResponseSchema),
    onSettled: () => {
      // Today shows identity names in habit-bucket headers; Becoming
      // lists every identity. Invalidate both so a freshly-created
      // identity surfaces immediately on either tab.
      qc.invalidateQueries({ queryKey: TODAY_QUERY_KEY });
      qc.invalidateQueries({ queryKey: BECOMING_QUERY_KEY });
    },
  });
}

// ── Suggest habits for a new identity (AI) ──────────────────────────────

export function useNewIdentityHabits() {
  return useMutation<ApiEnvelope<SuggestionsResponse>, HttpError, { identityName: string }>({
    mutationFn: ({ identityName }) =>
      postJson("/api/claude/new-identity-habits", { identityName }, suggestionsResponseSchema),
    // No invalidation — this mutation reads but doesn't write.
  });
}

// Re-export the suggestion shape so consumers (NewIdentityModal) can
// type their state without importing from /lib/prompts.
export type { HabitSuggestion, IdentityRowDto };
