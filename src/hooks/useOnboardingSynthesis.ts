"use client";

import { useMutation } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import {
  synthesizedProfileSchema,
  type SynthesizedProfile,
} from "@/lib/prompts/onboarding-synthesis";
import type { OnboardingMessage } from "@/lib/schemas/onboarding";
import { HttpError } from "./useIdentityMutations";

/*
 * Calls POST /api/claude/onboarding-synthesis (5.8) and returns the
 * Zod-validated synthesized profile.
 *
 * Non-streaming (D9 — tool use isn't streamed) so this is a regular
 * useMutation rather than the SSE machinery in useOnboardingTurn /
 * useSessionPlan. Status branches map directly to the 5-phase state
 * machine in OnboardingFlow.
 */

const responseSchema = z.object({ profile: synthesizedProfileSchema });
type Response = z.infer<typeof responseSchema>;

interface SynthesisVars {
  conversation: OnboardingMessage[];
}

export function useOnboardingSynthesis() {
  return useMutation<ApiEnvelope<Response>, HttpError, SynthesisVars>({
    mutationFn: async ({ conversation }) => {
      const res = await fetch("/api/claude/onboarding-synthesis", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversation }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new HttpError(`POST /api/claude/onboarding-synthesis failed`, res.status, text);
      }
      const env = (await res.json()) as ApiEnvelope<unknown>;
      return { ...env, data: responseSchema.parse(env.data) };
    },
  });
}

export type { SynthesizedProfile };
