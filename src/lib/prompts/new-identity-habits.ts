/*
 * New-identity-habits prompt + tool-use schema (task 5.3).
 *
 * Per D8: every Claude call expecting structured output declares a tool
 * with a strict input_schema; Claude returns the result in a tool_use
 * block instead of prose-with-JSON-fences. The Anthropic SDK validates
 * structure; Zod re-validates business invariants on the server boundary
 * (especially the quantitative-requires-unit+target rule which JSON
 * Schema can express but Anthropic's tool validation often won't enforce
 * at parse time).
 *
 * Two deliberate divergences from the prototype's prompt
 * (the original prototype:2811`):
 *   1. The prototype emits "binary" — we use "boolean" because that's
 *      what `habitTypeSchema` accepts. Speaking in our schema's vocabulary
 *      avoids a translation layer.
 *   2. The prototype emits Sunday=0 day-of-week numbers — we require
 *      ISO 1..7 (Mon=1..Sun=7) per D6. Schema-aligned, no translation.
 */

import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { z } from "zod";

import { frequencySchema } from "@/lib/schemas/habit";
import type { ProfileForContext } from "@/lib/claude/context";

// ── Output validation (post-tool-call) ──────────────────────────────────

/**
 * Per-habit shape Claude returns. Mirrors `createHabitSchema` minus
 * `identityIds` — those get supplied by NewIdentityModal at commit time
 * (task 5.4) once it knows the new identity's id.
 */
export const habitSuggestionSchema = z
  .object({
    name: z.string().min(1).max(120),
    type: z.enum(["boolean", "quantitative"]),
    // unit + target are .nullable().optional() because the JSON Schema
    // we send Anthropic doesn't require them — Claude correctly omits
    // them entirely for boolean habits. Making them .nullable() alone
    // would force Claude to emit `null` explicitly, which is stricter
    // than the tool spec and would reject every well-formed boolean
    // habit. The refine below still enforces the quantitative invariant.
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

export const newIdentityHabitsResponseSchema = z.object({
  habits: z.array(habitSuggestionSchema).min(1).max(10),
});

export type HabitSuggestion = z.infer<typeof habitSuggestionSchema>;
export type NewIdentityHabitsResponse = z.infer<typeof newIdentityHabitsResponseSchema>;

// ── Tool definition (sent to Anthropic) ─────────────────────────────────

/**
 * Anthropic Tool input schema. Mirrors the Zod shapes above but in JSON
 * Schema vocabulary — kept hand-written rather than auto-generated so the
 * tool description stays human-readable in API logs and the prompt
 * surface area stays small. Drift between this and `habitSuggestionSchema`
 * is caught at runtime by the Zod re-parse.
 */
export const SUGGEST_HABITS_TOOL: Tool = {
  name: "suggest_habits",
  description:
    "Propose 3 to 5 habits that the best practitioner of the named identity actually does. Mix daily, weekly, and times-per-week cadences as appropriate. Default to small, ambitious-but-attainable durations — better to start tiny and grow than to overcommit.",
  input_schema: {
    type: "object",
    properties: {
      habits: {
        type: "array",
        minItems: 1,
        maxItems: 10,
        items: {
          type: "object",
          properties: {
            name: {
              type: "string",
              description: "Verb-first, max 6 words. e.g. 'Morning walk', 'Read 20 pages'.",
            },
            type: {
              type: "string",
              enum: ["boolean", "quantitative"],
              description:
                "boolean = done/not done; quantitative = has a numeric target (sets, minutes, pages).",
            },
            unit: {
              type: ["string", "null"],
              description:
                "Unit of measure for quantitative habits (e.g. 'minutes', 'pages', 'sets'). Null for boolean habits.",
            },
            target: {
              type: ["integer", "null"],
              minimum: 1,
              description: "Target quantity for quantitative habits. Null for boolean habits.",
            },
            frequency: {
              oneOf: [
                { type: "object", properties: { type: { const: "daily" } }, required: ["type"] },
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
            durationMinutes: {
              type: ["integer", "null"],
              minimum: 1,
              description:
                "Realistic minutes per session. Most habits 5-15 min; runs/workouts/cooking up to 45. Omit for habits that aren't time-bounded.",
            },
            why: {
              type: "string",
              description: "One sentence, specific and non-obvious. Not a platitude.",
            },
            howToStart: {
              type: "string",
              description:
                "2-3 sentences: implementation intention, habit stacking, start absurdly small, environment design.",
            },
            keepGoing: {
              type: "string",
              description: "1-2 sentences for sustaining the habit past week 2-3.",
            },
          },
          required: ["name", "type", "frequency", "why", "howToStart", "keepGoing"],
        },
      },
    },
    required: ["habits"],
  },
};

// ── Prompts ─────────────────────────────────────────────────────────────

/** Profile fields the system prompt reads. Narrow shape = clear deps. */
export type NewIdentityHabitsProfile = Pick<ProfileForContext, "coachingTone" | "coachingNote">;

/**
 * Stable system prompt (per-user constant — `cacheBreakpoint: true` lets
 * Anthropic's prompt cache hit across the modal's input → review flow).
 * Voice + frame stay identical to the prototype's prose.
 */
export function newIdentityHabitsSystemPrompt(profile: NewIdentityHabitsProfile | null): string {
  const tone = profile?.coachingTone ?? "balanced";
  const note = profile?.coachingNote?.trim() ?? "";
  return [
    "You are a discipline coach grounded in habit science and classical wisdom.",
    "Someone has named an identity they want to become. Design 3 to 5 habits the best practitioner of that identity actually does — the kind a master would recognize as the real practice, not surface gestures.",
    "Mix cadences: some daily, some weekly, some times-per-week.",
    "Default small. This person is new to the practice. Most habits 5-15 minutes. Runs, workouts, cooking can go up to 45. Better to start tiny and grow than to overcommit.",
    `Coaching tone: ${tone}.`,
    note ? `\nNote about this person: ${note}` : "",
    "\nReply ONLY by invoking the suggest_habits tool. Do not preface with prose.",
  ]
    .filter(Boolean)
    .join(" ");
}

interface UserPromptArgs {
  identityName: string;
  /** Names of identities the user already has — helps Claude avoid duplicates. */
  existingIdentityNames: readonly string[];
  /** Names of habits the user already has — same. */
  existingHabitNames: readonly string[];
  /** Optional onboarding self-narrative. */
  narrative?: string | null;
}

export function newIdentityHabitsUserPrompt(args: UserPromptArgs): string {
  const lines: string[] = [`The person wants to become: "${args.identityName}"`];
  if (args.existingIdentityNames.length > 0) {
    lines.push(
      "",
      "They already cultivate these identities (don't double up — choose habits unique to the new one):",
      ...args.existingIdentityNames.map((n) => `- ${n}`),
    );
  }
  if (args.existingHabitNames.length > 0) {
    lines.push(
      "",
      "Existing habits they already have (don't re-propose these — they're covered):",
      ...args.existingHabitNames.map((n) => `- ${n}`),
    );
  }
  if (args.narrative) {
    lines.push("", `Background on this person:`, args.narrative);
  }
  lines.push("", "Now invoke suggest_habits.");
  return lines.join("\n");
}
