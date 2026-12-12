"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiEnvelope } from "@/lib/api/envelope";
import { todayDataSchema, type TodayData } from "@/lib/schemas/api-today";

export type { TodayData };

/*
 * Client-side hook for GET /api/today.
 *
 * Parses the server response through `todayDataSchema` so server/client
 * drift surfaces as a Zod error at the fetch boundary instead of silently
 * propagating bad shapes into the UI.
 *
 * `initialData` lets the parent server component (e.g. /today/page.tsx)
 * pre-fill the cache so the first paint has data — no loading flash.
 * QueryProvider's `staleTime: 30s` keeps the initialData fresh for a
 * normal tab-hop interval; the next mutation invalidates and refetches.
 */
async function fetchToday(): Promise<ApiEnvelope<TodayData>> {
  const res = await fetch("/api/today");
  if (!res.ok) throw new Error(`GET /api/today failed: ${res.status}`);
  const envelope = (await res.json()) as ApiEnvelope<unknown>;
  return { ...envelope, data: todayDataSchema.parse(envelope.data) };
}

export function useToday(opts?: { initialData?: ApiEnvelope<TodayData> }) {
  return useQuery({
    queryKey: ["today"],
    queryFn: fetchToday,
    initialData: opts?.initialData,
    // The envelope's `generatedAt` is when the server built this payload.
    // Without `initialDataUpdatedAt`, TanStack Query v5 treats `initialData`
    // as age 0 → instantly stale against `staleTime: 30s` → silent background
    // refetch on every mount. Using the envelope's real age defers the
    // refetch until the data actually ages out of the stale window.
    initialDataUpdatedAt: opts?.initialData
      ? new Date(opts.initialData.generatedAt).getTime()
      : undefined,
  });
}
