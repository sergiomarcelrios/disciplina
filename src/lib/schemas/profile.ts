import { z } from "zod";

export const coachingToneSchema = z.enum(["gentle", "balanced", "direct"]);
export const commitmentHorizonSchema = z.enum(["week", "month", "year", "decade", "unclear"]);

export const updateProfileSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  narrative: z.string().max(2000).optional(),
  coachingTone: coachingToneSchema.optional(),
  coachingNote: z.string().max(500).optional(),
  commitmentHorizon: commitmentHorizonSchema.optional(),
  timezone: z.string().min(3).max(64).optional(), // IANA TZ
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
