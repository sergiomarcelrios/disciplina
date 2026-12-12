"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import { supplementSchema, type Supplement } from "@/lib/prompts/stack-design";

export const STACK_QUERY_KEY = ["stack"] as const;

const stackRowSchema = z.object({
  id: z.string(),
  activeFrom: z.string(),
  activeTo: z.string().nullable(),
  goals: z.array(z.string()),
  disclaimer: z.string(),
  supplements: z.array(supplementSchema),
});

export type StackRow = z.infer<typeof stackRowSchema>;

const listSchema = z.object({
  active: stackRowSchema.nullable(),
  history: z.array(stackRowSchema),
});

const designSchema = z.object({
  goals: z.array(z.string()),
  disclaimer: z.string(),
  supplements: z.array(supplementSchema),
  bloodworkUsed: z.boolean(),
});

export type StackDesign = z.infer<typeof designSchema>;

const saveSchema = z.object({ stack: stackRowSchema });

export function useStack() {
  return useQuery<ApiEnvelope<z.infer<typeof listSchema>>>({
    queryKey: STACK_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/stack");
      if (!res.ok) throw new Error(`GET /api/stack failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: listSchema.parse(envelope.data) };
    },
  });
}

export function useDesignStack() {
  return useMutation<ApiEnvelope<StackDesign>, Error, { goals: string[] }>({
    mutationFn: async (input) => {
      const res = await fetch("/api/claude/stack-design", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(`POST /api/claude/stack-design failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: designSchema.parse(envelope.data) };
    },
  });
}

export function useSaveStack() {
  const qc = useQueryClient();
  return useMutation<
    ApiEnvelope<{ stack: StackRow }>,
    Error,
    { goals: string[]; disclaimer: string; supplements: Supplement[] }
  >({
    mutationFn: async (input) => {
      const res = await fetch("/api/stack", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(`POST /api/stack failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: saveSchema.parse(envelope.data) };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: STACK_QUERY_KEY });
    },
  });
}

export function useEndStack() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ ok: boolean }>, Error, void>({
    mutationFn: async () => {
      const res = await fetch("/api/stack", { method: "DELETE" });
      if (!res.ok) throw new Error(`DELETE /api/stack failed: ${res.status}`);
      return (await res.json()) as ApiEnvelope<{ ok: boolean }>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: STACK_QUERY_KEY });
    },
  });
}
