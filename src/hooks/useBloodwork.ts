"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import type { CreateBloodworkInput } from "@/lib/schemas/bloodwork";

export const BLOODWORK_QUERY_KEY = ["bloodwork"] as const;

const entrySchema = z.object({
  id: z.string(),
  drawnAt: z.string(),
  values: z.record(z.string(), z.number()).default({}),
  notes: z.string().default(""),
  createdAt: z.string(),
});

const listSchema = z.object({ entries: z.array(entrySchema) });
const createSchema = z.object({ entry: entrySchema });

export type BloodworkEntry = z.infer<typeof entrySchema>;

export function useBloodwork() {
  return useQuery<ApiEnvelope<{ entries: BloodworkEntry[] }>>({
    queryKey: BLOODWORK_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/bloodwork");
      if (!res.ok) throw new Error(`GET /api/bloodwork failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: listSchema.parse(envelope.data) };
    },
  });
}

export function useCreateBloodwork() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ entry: BloodworkEntry }>, Error, CreateBloodworkInput>({
    mutationFn: async (input) => {
      const res = await fetch("/api/bloodwork", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(`POST /api/bloodwork failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: createSchema.parse(envelope.data) };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: BLOODWORK_QUERY_KEY });
    },
  });
}
