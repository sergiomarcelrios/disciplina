"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import {
  protocolDesignResponseSchema,
  supplementAdditionSchema,
  type ProtocolDesignResponse,
} from "@/lib/prompts/protocol-design";

export const PROTOCOL_QUERY_KEY = ["protocol"] as const;

const protocolRowSchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  durationDays: z.number().int(),
  content: z.object({
    principles: z.array(z.string()),
    phases: z.array(
      z.object({
        name: z.string(),
        days: z.string(),
        practices: z.array(z.string()),
        avoid: z.array(z.string()),
      }),
    ),
    successSignals: z.array(z.string()),
    supplementAdditions: z.array(supplementAdditionSchema),
    situation: z.string(),
  }),
});

export type ProtocolRow = z.infer<typeof protocolRowSchema>;

const listSchema = z.object({
  active: protocolRowSchema.nullable(),
  history: z.array(protocolRowSchema),
});

const designSchema = z.object({ design: protocolDesignResponseSchema });

const saveSchema = z.object({ protocol: protocolRowSchema });

export function useProtocol() {
  return useQuery<ApiEnvelope<z.infer<typeof listSchema>>>({
    queryKey: PROTOCOL_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/protocol");
      if (!res.ok) throw new Error(`GET /api/protocol failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: listSchema.parse(envelope.data) };
    },
  });
}

export function useDesignProtocol() {
  return useMutation<
    ApiEnvelope<{ design: ProtocolDesignResponse }>,
    Error,
    { typeId: string; durationDays: number; situation?: string }
  >({
    mutationFn: async (input) => {
      const res = await fetch("/api/claude/protocol-design", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(`POST /api/claude/protocol-design failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: designSchema.parse(envelope.data) };
    },
  });
}

export function useSaveProtocol() {
  const qc = useQueryClient();
  return useMutation<
    ApiEnvelope<{ protocol: ProtocolRow }>,
    Error,
    {
      typeId: string;
      durationDays: number;
      design: ProtocolDesignResponse;
      situation?: string;
    }
  >({
    mutationFn: async (input) => {
      const res = await fetch("/api/protocol", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(`POST /api/protocol failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: saveSchema.parse(envelope.data) };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: PROTOCOL_QUERY_KEY });
    },
  });
}

export function useEndProtocol() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ ok: boolean }>, Error, void>({
    mutationFn: async () => {
      const res = await fetch("/api/protocol", { method: "DELETE" });
      if (!res.ok) throw new Error(`DELETE /api/protocol failed: ${res.status}`);
      return (await res.json()) as ApiEnvelope<{ ok: boolean }>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: PROTOCOL_QUERY_KEY });
    },
  });
}
