"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import type { SynthesizedProfile } from "@/lib/prompts/onboarding-synthesis";
import { BECOMING_QUERY_KEY, TODAY_QUERY_KEY } from "./useToggleHabit";
import { HttpError } from "./useIdentityMutations";

/*
 * Calls POST /api/onboarding/commit (5.13). The server runs the whole
 * write inside prisma.$transaction so success means "everything
 * persisted"; failure means "nothing persisted, retry safely".
 *
 * Invalidates both Today and Becoming on success — the new identities
 * + habits will surface on either tab the user opens next.
 */

const responseSchema = z.object({
  committed: z.literal(true),
  identityCount: z.number().int().nonnegative(),
  habitCount: z.number().int().nonnegative(),
});

type Response = z.infer<typeof responseSchema>;

export function useOnboardingCommit() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<Response>, HttpError, SynthesizedProfile>({
    mutationFn: async (profile) => {
      const res = await fetch("/api/onboarding/commit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(profile),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new HttpError(`POST /api/onboarding/commit failed`, res.status, text);
      }
      const env = (await res.json()) as ApiEnvelope<unknown>;
      return { ...env, data: responseSchema.parse(env.data) };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: TODAY_QUERY_KEY });
      qc.invalidateQueries({ queryKey: BECOMING_QUERY_KEY });
    },
  });
}
