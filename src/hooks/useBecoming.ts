"use client";

import { useQuery } from "@tanstack/react-query";

import type { ApiEnvelope } from "@/lib/api/envelope";
import { becomingDataSchema, type BecomingData } from "@/lib/schemas/api-becoming";

export type { BecomingData };

/*
 * Client-side hook for GET /api/becoming.
 *
 * Same shape as `useToday`: parse via Zod at the fetch boundary, hydrate
 * from server-rendered `initialData`, and use `initialDataUpdatedAt` to
 * defer the background refetch until the envelope's `generatedAt` ages
 * out of QueryProvider's stale window (otherwise TanStack treats
 * `initialData` as age 0 → instant refetch on every mount).
 */
async function fetchBecoming(): Promise<ApiEnvelope<BecomingData>> {
  const res = await fetch("/api/becoming");
  if (!res.ok) throw new Error(`GET /api/becoming failed: ${res.status}`);
  const envelope = (await res.json()) as ApiEnvelope<unknown>;
  return { ...envelope, data: becomingDataSchema.parse(envelope.data) };
}

export function useBecoming(opts?: { initialData?: ApiEnvelope<BecomingData> }) {
  return useQuery({
    queryKey: ["becoming"],
    queryFn: fetchBecoming,
    initialData: opts?.initialData,
    initialDataUpdatedAt: opts?.initialData
      ? new Date(opts.initialData.generatedAt).getTime()
      : undefined,
  });
}
