"use client";

import { useQuery } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";
import { habitDtoSchema, logDtoSchema } from "@/lib/schemas/api-today";

export const THIS_WEEK_QUERY_KEY = ["this-week"] as const;

const entrySchema = z.object({
  habit: habitDtoSchema,
  time: z.string().nullable(),
  timeMinutes: z.number(),
  log: logDtoSchema.nullable(),
});

const daySchema = z.object({
  dateKey: z.string(),
  isoDow: z.number().int().min(1).max(7),
  entries: z.array(entrySchema),
});

const thisWeekSchema = z.object({
  weekKey: z.string(),
  days: z.array(daySchema).length(7),
});

export type ThisWeekData = z.infer<typeof thisWeekSchema>;
export type ThisWeekDay = z.infer<typeof daySchema>;
export type ThisWeekEntry = z.infer<typeof entrySchema>;

export function useThisWeek(weekKey: string, opts?: { initialData?: ApiEnvelope<ThisWeekData> }) {
  return useQuery<ApiEnvelope<ThisWeekData>>({
    queryKey: [...THIS_WEEK_QUERY_KEY, weekKey],
    queryFn: async () => {
      const res = await fetch(`/api/this-week?week=${encodeURIComponent(weekKey)}`);
      if (!res.ok) throw new Error(`GET /api/this-week failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: thisWeekSchema.parse(envelope.data) };
    },
    initialData: opts?.initialData,
    initialDataUpdatedAt: opts?.initialData
      ? new Date(opts.initialData.generatedAt).getTime()
      : undefined,
  });
}
