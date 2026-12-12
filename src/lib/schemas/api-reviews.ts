import { z } from "zod";

import { WEEKLY_PROMPTS } from "@/lib/constants/weekly-prompts";

/*
 * Wire contracts for /api/reviews/daily + /api/reviews/weekly (task 6.10).
 *
 * Daily review: three optional free-text fields. Server enforces
 * "at least one non-empty" (matches the modal's validation gate).
 * The modal accepts editing-after-save, so the server upserts on
 * the (userId, dateKey) unique constraint.
 *
 * Weekly review: answers keyed by the WEEKLY_PROMPTS strings.
 * Refines that at least one answer is non-empty. Same upsert pattern
 * on (userId, weekKey).
 */

const DATE_KEY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
  message: "dateKey/weekKey must be YYYY-MM-DD",
});

export const dailyReviewSaveSchema = z
  .object({
    dateKey: DATE_KEY,
    didWell: z.string().max(4000).nullable().optional(),
    fellShort: z.string().max(4000).nullable().optional(),
    tomorrow: z.string().max(4000).nullable().optional(),
  })
  .refine(
    (r) =>
      [r.didWell, r.fellShort, r.tomorrow].some(
        (v) => typeof v === "string" && v.trim().length > 0,
      ),
    { message: "At least one field must be non-empty", path: ["didWell"] },
  );

const WEEKLY_PROMPT_KEYS = WEEKLY_PROMPTS as readonly string[];

export const weeklyAnswersSchema = z
  .record(z.string(), z.string().max(4000))
  .refine(
    (answers) =>
      Object.entries(answers).some(
        ([k, v]) => WEEKLY_PROMPT_KEYS.includes(k) && v.trim().length > 0,
      ),
    { message: "At least one weekly-prompt answer must be non-empty" },
  );

export const weeklyReviewSaveSchema = z.object({
  weekKey: DATE_KEY,
  answers: weeklyAnswersSchema,
});

export type DailyReviewSaveInput = z.infer<typeof dailyReviewSaveSchema>;
export type WeeklyReviewSaveInput = z.infer<typeof weeklyReviewSaveSchema>;
