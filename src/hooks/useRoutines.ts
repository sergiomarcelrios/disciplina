"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import {
  routineStepSchema,
  routineTypeSchema,
  type CreateRoutineInput,
  type RoutineType,
} from "@/lib/schemas/routine";

export const ROUTINES_QUERY_KEY = ["routines"] as const;

const routineRowSchema = z.object({
  id: z.string(),
  type: routineTypeSchema,
  optimizeFor: z.array(z.string()),
  steps: z.array(routineStepSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type RoutineRow = z.infer<typeof routineRowSchema>;

const listSchema = z.object({ routines: z.array(routineRowSchema) });
const oneSchema = z.object({ routine: routineRowSchema.nullable() });
const savedSchema = z.object({ routine: routineRowSchema });

export function useRoutines() {
  return useQuery<ApiEnvelope<{ routines: RoutineRow[] }>>({
    queryKey: ROUTINES_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/routines");
      if (!res.ok) throw new Error(`GET /api/routines failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: listSchema.parse(envelope.data) };
    },
  });
}

export function useRoutine(type: RoutineType) {
  return useQuery<ApiEnvelope<{ routine: RoutineRow | null }>>({
    queryKey: [...ROUTINES_QUERY_KEY, type],
    queryFn: async () => {
      const res = await fetch(`/api/routines/${type}`);
      if (!res.ok) throw new Error(`GET /api/routines/${type} failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: oneSchema.parse(envelope.data) };
    },
  });
}

export function useSaveRoutine() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ routine: RoutineRow }>, Error, CreateRoutineInput>({
    mutationFn: async (input) => {
      const res = await fetch("/api/routines", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(`POST /api/routines failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: savedSchema.parse(envelope.data) };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ROUTINES_QUERY_KEY });
    },
  });
}

export function useDeleteRoutine() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ ok: boolean }>, Error, { type: RoutineType }>({
    mutationFn: async ({ type }) => {
      const res = await fetch(`/api/routines/${type}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`DELETE /api/routines/${type} failed: ${res.status}`);
      return (await res.json()) as ApiEnvelope<{ ok: boolean }>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ROUTINES_QUERY_KEY });
    },
  });
}
