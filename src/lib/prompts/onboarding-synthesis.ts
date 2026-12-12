/*
 * synthesize_profile tool definition (task 5.8). The structured-output
 * counterpart to ONBOARDING_SYNTHESIS_PROMPT — Anthropic returns the
 * shape Claude assembles via tool_use, which is then re-validated
 * server-side by Zod (D8 belt-and-suspenders) before reaching the
 * review screen.
 *
 * Why a separate file from `onboarding.ts`: the prose prompts have
 * snapshot tests pinning their editorial voice; the tool schema has
 * structural tests pinning its shape. Keeping them apart means a tweak
 * to either side doesn't churn the other's test suite.
 */

import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { z } from "zod";

import { frequencySchema } from "@/lib/schemas/habit";

// ── Output validation (post-tool-call) ──────────────────────────────────

const COACHING_TONES = ["gentle", "balanced", "direct"] as const;
const COMMITMENT_HORIZONS = ["week", "month", "year", "decade", "unclear"] as const;

const synthesizedHabitSchema = z
  .object({
    name: z.string().min(1).max(120),
    type: z.enum(["boolean", "quantitative"]),
    unit: z.string().min(1).max(40).nullable().optional(),
    target: z.number().int().positive().nullable().optional(),
    frequency: frequencySchema,
    durationMinutes: z.number().int().positive().nullable().optional(),
    why: z.string().min(1).max(2000),
    howToStart: z.string().min(1).max(2000),
    keepGoing: z.string().min(1).max(2000),
  })
  .refine((h) => h.type !== "quantitative" || (h.unit != null && h.target != null), {
    message: "Quantitative habits must have unit and target",
    path: ["type"],
  });

const synthesizedIdentitySchema = z.object({
  name: z.string().min(1).max(120),
  /** 1-sentence rationale citing what the user said. Stored alongside the identity for audit. */
  origin: z.string().min(1).max(500),
  habits: z.array(synthesizedHabitSchema).min(1).max(5),
});

export const synthesizedProfileSchema = z.object({
  name: z.string().min(1).max(80),
  narrative: z.string().min(1).max(2000),
  coachingTone: z.enum(COACHING_TONES),
  coachingNote: z.string().min(1).max(500),
  commitmentHorizon: z.enum(COMMITMENT_HORIZONS),
  identities: z.array(synthesizedIdentitySchema).min(2).max(4),
});

export type SynthesizedProfile = z.infer<typeof synthesizedProfileSchema>;
export type SynthesizedIdentity = z.infer<typeof synthesizedIdentitySchema>;
export type SynthesizedHabit = z.infer<typeof synthesizedHabitSchema>;

// ── Tool definition (sent to Anthropic) ─────────────────────────────────

/**
 * Per D8, this is the ONLY way Claude returns the synthesized profile
 * for the onboarding flow. The synthesis system prompt instructs Claude
 * to invoke this tool exclusively (no prose preamble).
 *
 * Note the parallel with SUGGEST_HABITS_TOOL: unit + target are NOT
 * required so Claude can omit them for boolean habits — the
 * `req: ['name','type','frequency','why','howToStart','keepGoing']`
 * list mirrors what the JSON Schema actually demands. The Zod refine
 * still enforces the quantitative-requires-unit+target invariant on
 * the way back through.
 */
export const SYNTHESIZE_PROFILE_TOOL: Tool = {
  name: "synthesize_profile",
  description:
    "Synthesize the user's onboarding interview into a profile + 2-4 character-shaped identities, each with 2-3 concrete starter habits.",
  input_schema: {
    type: "object",
    properties: {
      name: {
        type: "string",
        description: "How they'd like to be addressed (first name or preferred nickname).",
      },
      narrative: {
        type: "string",
        description:
          "2-3 sentences in third person, literary tone, using the user's own striking language where possible.",
      },
      coachingTone: { type: "string", enum: [...COACHING_TONES] },
      coachingNote: {
        type: "string",
        description:
          "1 short sentence — something specific about how to speak with them. Third person.",
      },
      commitmentHorizon: { type: "string", enum: [...COMMITMENT_HORIZONS] },
      identities: {
        type: "array",
        minItems: 2,
        maxItems: 4,
        items: {
          type: "object",
          properties: {
            name: {
              type: "string",
              description:
                "Phrased as a character — 'a patient presence', 'someone who writes every morning'.",
            },
            origin: {
              type: "string",
              description: "1 short sentence: what the user said that suggests this identity.",
            },
            habits: {
              type: "array",
              minItems: 1,
              maxItems: 5,
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  type: { type: "string", enum: ["boolean", "quantitative"] },
                  unit: { type: ["string", "null"] },
                  target: { type: ["integer", "null"], minimum: 1 },
                  frequency: {
                    oneOf: [
                      {
                        type: "object",
                        properties: { type: { const: "daily" } },
                        required: ["type"],
                      },
                      {
                        type: "object",
                        properties: { type: { const: "weekdays" } },
                        required: ["type"],
                      },
                      {
                        type: "object",
                        properties: {
                          type: { const: "custom_days" },
                          daysOfWeek: {
                            type: "array",
                            items: { type: "integer", minimum: 1, maximum: 7 },
                            minItems: 1,
                            maxItems: 7,
                            description: "ISO day-of-week: Monday=1, Sunday=7.",
                          },
                        },
                        required: ["type", "daysOfWeek"],
                      },
                      {
                        type: "object",
                        properties: {
                          type: { const: "times_per_week" },
                          timesPerWeek: { type: "integer", minimum: 1, maximum: 7 },
                        },
                        required: ["type", "timesPerWeek"],
                      },
                    ],
                  },
                  durationMinutes: { type: ["integer", "null"], minimum: 1 },
                  why: { type: "string" },
                  howToStart: { type: "string" },
                  keepGoing: { type: "string" },
                },
                required: ["name", "type", "frequency", "why", "howToStart", "keepGoing"],
              },
            },
          },
          required: ["name", "origin", "habits"],
        },
      },
    },
    required: [
      "name",
      "narrative",
      "coachingTone",
      "coachingNote",
      "commitmentHorizon",
      "identities",
    ],
  },
};
