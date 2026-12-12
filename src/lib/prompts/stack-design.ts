import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { z } from "zod";

import { BIOMARKERS } from "@/lib/constants/bloodwork";
import { STACK_GOALS, STACK_GOAL_IDS } from "@/lib/constants/stack";

/*
 * Stack-design prompt + tool-use schema (task 9.4).
 *
 * D8: structured output via tool use rather than fenced JSON. D10: stable
 * system prompt marked with `cacheBreakpoint: true` so a user who
 * redesigns mid-session hits the prompt cache.
 *
 * The prototype's prompt is at the original prototype:3140. We
 * preserve its substance — evidence-based educator, 4-8 supplements,
 * factor bloodwork when present — and promote the ad-hoc JSON shape to
 * an explicit JSON Schema tool so Anthropic can reject malformed output
 * before we ever see it.
 */

// ── Output validation ──────────────────────────────────────────────────

export const TIMINGS = ["morning", "daytime", "evening", "anytime"] as const;
export const EVIDENCE_LEVELS = ["strong", "moderate", "emerging"] as const;

export const supplementSchema = z.object({
  name: z.string().min(1).max(100),
  dose: z.string().min(1).max(80),
  timing: z.enum(TIMINGS),
  purpose: z.string().min(1).max(500),
  evidence: z.enum(EVIDENCE_LEVELS),
  notes: z.string().max(500).nullable().optional(),
  bloodworkDriven: z.boolean().nullable().optional(),
});

export const stackDesignResponseSchema = z.object({
  disclaimer: z.string().min(1).max(500),
  supplements: z.array(supplementSchema).min(1).max(12),
});

export type Supplement = z.infer<typeof supplementSchema>;
export type StackDesignResponse = z.infer<typeof stackDesignResponseSchema>;

// ── Tool definition ────────────────────────────────────────────────────

export const DESIGN_STACK_TOOL: Tool = {
  name: "design_stack",
  description:
    "Design a supplement stack of 4 to 8 items for the stated goals. Lead with strong and moderate evidence; emerging is acceptable when the goal is unusual. Factor bloodwork when supplied — flag biomarker-driven picks with bloodworkDriven=true.",
  input_schema: {
    type: "object",
    properties: {
      disclaimer: {
        type: "string",
        description:
          "One or two sentences reminding the user this is educational, not medical advice, and that they should consult a physician.",
      },
      supplements: {
        type: "array",
        minItems: 1,
        maxItems: 12,
        items: {
          type: "object",
          properties: {
            name: {
              type: "string",
              description: "Common name of the supplement (e.g. 'Magnesium glycinate').",
            },
            dose: {
              type: "string",
              description: "Dosage + form. e.g. '200-400mg', '2g split between meals'.",
            },
            timing: {
              type: "string",
              enum: TIMINGS as unknown as string[],
              description: "When to take it, broadly.",
            },
            purpose: {
              type: "string",
              description:
                "One sentence: why THIS supplement for THIS goal. Specific, not generic.",
            },
            evidence: {
              type: "string",
              enum: EVIDENCE_LEVELS as unknown as string[],
              description: "Strength of evidence for the supplement's effect on the stated goal.",
            },
            notes: {
              type: ["string", "null"],
              description: "Optional: caveats, interactions, or quality markers.",
            },
            bloodworkDriven: {
              type: ["boolean", "null"],
              description:
                "True when this recommendation specifically addresses an out-of-range biomarker from the user's bloodwork.",
            },
          },
          required: ["name", "dose", "timing", "purpose", "evidence"],
        },
      },
    },
    required: ["disclaimer", "supplements"],
  },
};

// ── Prompts ────────────────────────────────────────────────────────────

export interface StackPromptArgs {
  goalIds: readonly string[];
  /**
   * Partial map of biomarkerId → value. Matches the shape the Bloodwork
   * schema produces (missing keys allowed). Empty or undefined means
   * "no bloodwork on file".
   */
  bloodworkValues?: Partial<Record<string, number>>;
}

export function stackDesignSystemPrompt(): string {
  return [
    "You are an evidence-based health educator.",
    "You NEVER replace medical advice — every response names that this is educational.",
    "Focus on strong and moderate evidence supplements; include emerging options only when the goal calls for it.",
    "Reply ONLY by invoking the design_stack tool. Do not preface with prose.",
  ].join(" ");
}

export function stackDesignUserPrompt(args: StackPromptArgs): string {
  const goalLabels = args.goalIds
    .map((id) => STACK_GOALS.find((g) => g.id === id)?.label)
    .filter(Boolean) as string[];

  const lines: string[] = [`Design a supplement stack optimized for: ${goalLabels.join(", ")}.`];

  if (args.bloodworkValues && Object.keys(args.bloodworkValues).length > 0) {
    lines.push("", "Bloodwork (factor in; flag lab-driven picks with bloodworkDriven=true):");
    for (const bm of BIOMARKERS) {
      const v = args.bloodworkValues[bm.id];
      if (typeof v !== "number") continue;
      lines.push(`- ${bm.label}: ${v} ${bm.unit} (optimal ${bm.optimal})`);
    }
  }

  lines.push(
    "",
    "Select 4 to 8 supplements. For each provide name, dose, timing, purpose, evidence level, and optional notes.",
    "Now invoke design_stack.",
  );
  return lines.join("\n");
}

export function isValidGoalId(id: string): boolean {
  return STACK_GOAL_IDS.includes(id);
}
