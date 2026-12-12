/*
 * Bloodwork input schema. `values` is a record keyed by biomarker id;
 * only known ids are accepted. Numeric values are coerced from strings
 * at the API boundary so the <input type="number"> can submit without
 * a client-side parse.
 *
 * D11: every entry is an independent row in the time-series table —
 * no overwrite. The `drawnAt` date uniquely identifies the draw per
 * user for display, but we don't enforce uniqueness at the DB level
 * because repeat draws on the same day (e.g. morning vs. evening) are
 * legitimate.
 */
import { z } from "zod";

import { BIOMARKER_IDS } from "@/lib/constants/bloodwork";

const DATE_KEY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
  message: "drawnAt must be YYYY-MM-DD",
});

const biomarkerKeys = BIOMARKER_IDS as [string, ...string[]];
const biomarkerKeyEnum = z.enum(biomarkerKeys);

/**
 * Partial record of biomarker → numeric value. Missing keys are allowed
 * (users enter what they have); unknown keys are rejected so stale
 * markers removed from BIOMARKERS can't be silently preserved.
 */
const biomarkerValues = z.partialRecord(biomarkerKeyEnum, z.coerce.number().finite());

export const createBloodworkSchema = z.object({
  drawnAt: DATE_KEY,
  values: biomarkerValues,
  notes: z.string().max(2000).default(""),
});

export type CreateBloodworkInput = z.infer<typeof createBloodworkSchema>;
export type BloodworkValues = z.infer<typeof biomarkerValues>;
