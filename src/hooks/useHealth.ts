"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import {
  HEALTH_PROVIDER_IDS,
  type HealthProviderId,
  type NormalizedMetricKey,
} from "@/lib/constants/health";

/*
 * Health-state hook. One query keyed ["health"] reads the merged
 * providers + metrics envelope; connect/disconnect mutations invalidate
 * it so the UI picks up the re-merged DailyMetric set in the response.
 *
 * Schema parse is permissive on purpose — the `metrics` object is
 * user-shaped JSON from the DailyMetric blob, so we validate at the
 * row-level shape (day keys map to objects with a `sources` map) and
 * trust the server's own write path to keep contents sensible.
 */

export const HEALTH_QUERY_KEY = ["health"] as const;

const providerView = z.object({
  id: z.string(),
  providerId: z.enum(HEALTH_PROVIDER_IDS as [HealthProviderId, ...HealthProviderId[]]),
  name: z.string(),
  blurb: z.string(),
  metrics: z.array(z.string()),
  connected: z.boolean(),
  connectedAt: z.string(),
  lastSyncAt: z.string(),
});

const metricRow = z
  .object({
    sources: z.record(z.string(), z.string()).default({}),
  })
  .catchall(z.union([z.number(), z.record(z.string(), z.string())]));

const healthStateSchema = z.object({
  providers: z.array(providerView),
  metrics: z.record(z.string(), metricRow),
});

export type HealthProviderView = z.infer<typeof providerView>;
export type HealthState = z.infer<typeof healthStateSchema>;

export type DayMetrics = Partial<Record<NormalizedMetricKey, number>> & {
  sources: Partial<Record<NormalizedMetricKey, HealthProviderId>>;
};

export function useHealth() {
  return useQuery<ApiEnvelope<HealthState>>({
    queryKey: HEALTH_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/health");
      if (!res.ok) throw new Error(`GET /api/health failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: healthStateSchema.parse(envelope.data) };
    },
  });
}

export function useConnectHealth() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<HealthState>, Error, { providerId: HealthProviderId }>({
    mutationFn: async ({ providerId }) => {
      const res = await fetch("/api/health", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ providerId }),
      });
      if (!res.ok) throw new Error(`POST /api/health failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: healthStateSchema.parse(envelope.data) };
    },
    onSuccess: (envelope) => {
      qc.setQueryData(HEALTH_QUERY_KEY, envelope);
    },
  });
}

export function useDisconnectHealth() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<HealthState>, Error, { providerId: HealthProviderId }>({
    mutationFn: async ({ providerId }) => {
      const res = await fetch(`/api/health?provider=${encodeURIComponent(providerId)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`DELETE /api/health failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: healthStateSchema.parse(envelope.data) };
    },
    onSuccess: (envelope) => {
      qc.setQueryData(HEALTH_QUERY_KEY, envelope);
    },
  });
}
