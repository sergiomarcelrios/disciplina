"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { ReflectionPayload } from "@/lib/api/reflection-data";

async function fetchReflection(): Promise<ApiEnvelope<ReflectionPayload>> {
  const res = await fetch("/api/reflection");
  if (!res.ok) throw new Error(`GET /api/reflection failed: ${res.status}`);
  return res.json();
}

/*
 * useReflection mirrors useToday / useBecoming — SSR-prefetch-hydrated
 * query. `initialDataUpdatedAt` is set from the envelope's generatedAt
 * so TanStack doesn't treat the SSR payload as age-0 and instantly
 * refetch on every mount.
 */
export function useReflection(opts?: { initialData?: ApiEnvelope<ReflectionPayload> }) {
  return useQuery({
    queryKey: ["reflection"],
    queryFn: fetchReflection,
    initialData: opts?.initialData,
    initialDataUpdatedAt: opts?.initialData
      ? new Date(opts.initialData.generatedAt).getTime()
      : undefined,
  });
}

export type { ReflectionPayload };
