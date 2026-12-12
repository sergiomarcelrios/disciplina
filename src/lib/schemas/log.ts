/*
 * HabitLog input shapes for /api/habits/[id]/{toggle,skip,quantity}.
 *
 * The skip reason is narrowed to `FRICTION_REASON_IDS` — a free-form string
 * would let callers persist reasons that `frictionSummary` can't map to a
 * display label, silently poisoning the Becoming view's stats.
 */
import { z } from "zod";
import { FRICTION_REASON_IDS } from "@/lib/constants/friction";

export const skipHabitSchema = z.object({
  reason: z.enum(FRICTION_REASON_IDS),
});

export const setQuantitySchema = z.object({
  quantity: z.number().int().min(0).max(10_000),
});

export type SkipHabitInput = z.infer<typeof skipHabitSchema>;
export type SetQuantityInput = z.infer<typeof setQuantitySchema>;
