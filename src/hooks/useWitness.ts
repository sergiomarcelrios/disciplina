"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import { WITNESS_PRESET_IDS, type WitnessPresetId } from "@/lib/constants/witness";

export const WITNESS_QUERY_KEY = ["witness"] as const;
export const WITNESS_VIEW_QUERY_KEY = ["witness", "view"] as const;
export const WITNESS_NUDGE_QUERY_KEY = ["witness", "nudges"] as const;

const witnessRowSchema = z
  .object({
    id: z.string(),
    presetId: z.enum(WITNESS_PRESET_IDS as [WitnessPresetId, ...WitnessPresetId[]]).nullable(),
    connectedUserId: z.string().nullable(),
    name: z.string(),
    handle: z.string(),
    connectedAt: z.string(),
    lastSeenAt: z.string(),
    currentSignal: z.string().nullable(),
  })
  .nullable();

const viewSchema = z
  .object({
    identities: z.array(z.string()),
    consistency7d: z.number(),
    reviewedToday: z.boolean(),
    lastWeeklyReviewExists: z.boolean(),
  })
  .strict();

const nudgeSchema = z.object({
  id: z.string(),
  direction: z.enum(["to_them", "from_them"]),
  text: z.string(),
  ts: z.string(),
});

export type WitnessRow = z.infer<typeof witnessRowSchema>;
export type WitnessView = z.infer<typeof viewSchema>;
export type NudgeRow = z.infer<typeof nudgeSchema>;

export function useWitness() {
  return useQuery<ApiEnvelope<{ witness: WitnessRow }>>({
    queryKey: WITNESS_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/witness/connect");
      if (!res.ok) throw new Error(`GET /api/witness/connect failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      const parsed = z.object({ witness: witnessRowSchema }).parse(envelope.data);
      return { ...envelope, data: parsed };
    },
  });
}

export function useWitnessView() {
  return useQuery<ApiEnvelope<{ view: WitnessView | null }>>({
    queryKey: WITNESS_VIEW_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/witness/view");
      if (!res.ok) throw new Error(`GET /api/witness/view failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      const parsed = z.object({ view: viewSchema.nullable() }).parse(envelope.data);
      return { ...envelope, data: parsed };
    },
  });
}

export function useConnectWitness() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ witness: WitnessRow }>, Error, { presetId: WitnessPresetId }>({
    mutationFn: async ({ presetId }) => {
      const res = await fetch("/api/witness/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ presetId }),
      });
      if (!res.ok) throw new Error(`POST /api/witness/connect failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      const parsed = z.object({ witness: witnessRowSchema }).parse(envelope.data);
      return { ...envelope, data: parsed };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: WITNESS_QUERY_KEY });
      qc.invalidateQueries({ queryKey: WITNESS_VIEW_QUERY_KEY });
      qc.invalidateQueries({ queryKey: WITNESS_NUDGE_QUERY_KEY });
    },
  });
}

export function useDisconnectWitness() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ ok: boolean }>, Error, void>({
    mutationFn: async () => {
      const res = await fetch("/api/witness/connect", { method: "DELETE" });
      if (!res.ok) throw new Error(`DELETE /api/witness/connect failed: ${res.status}`);
      return (await res.json()) as ApiEnvelope<{ ok: boolean }>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: WITNESS_QUERY_KEY });
      qc.invalidateQueries({ queryKey: WITNESS_VIEW_QUERY_KEY });
      qc.invalidateQueries({ queryKey: WITNESS_NUDGE_QUERY_KEY });
    },
  });
}

export function useNudges() {
  return useQuery<ApiEnvelope<{ nudges: NudgeRow[] }>>({
    queryKey: WITNESS_NUDGE_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/witness/nudge");
      if (!res.ok) throw new Error(`GET /api/witness/nudge failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      const parsed = z.object({ nudges: z.array(nudgeSchema) }).parse(envelope.data);
      return { ...envelope, data: parsed };
    },
    // 15s polling floor. When SSE lands on the same serverless
    // instance the nudge arrives instantly (see useNudgeStream);
    // polling catches cross-instance + disconnected cases.
    refetchInterval: 15_000,
  });
}

export function useSendNudge() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ nudges: NudgeRow[] }>, Error, { text: string }>({
    mutationFn: async ({ text }) => {
      const res = await fetch("/api/witness/nudge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) throw new Error(`POST /api/witness/nudge failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      const parsed = z.object({ nudges: z.array(nudgeSchema) }).parse(envelope.data);
      return { ...envelope, data: parsed };
    },
    onSuccess: (env) => {
      qc.setQueryData(WITNESS_NUDGE_QUERY_KEY, env);
    },
  });
}
