/*
 * `synthesize_patterns` tool (task 6.7). Structured output for the
 * Reflection "Patterns" panel — Claude reads weekly reviews and invokes
 * this tool with three arrays of short sentences.
 *
 * Shape rationale is in `patterns.ts`; this file owns only the tool
 * schema (what we send to Anthropic) + the Zod re-validator (what we
 * trust on the way back). Defense in depth: JSON Schema enforces
 * structure, Zod enforces our cardinality + length invariants.
 */

import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { z } from "zod";

// ── Output validation (post-tool-call) ──────────────────────────────────

/**
 * Each bucket is an array of short sentences. The cardinality caps
 * mirror the UI: each bucket renders as a list; more than 5 entries is
 * noise, not signal. Tensions can be empty (a clean stretch genuinely
 * has none); themes + openings must have at least one so the panel
 * always has something to say when the user generates.
 */
export const synthesizedPatternsSchema = z.object({
  themes: z.array(z.string().min(1).max(400)).min(1).max(5),
  tensions: z.array(z.string().min(1).max(400)).max(5),
  openings: z.array(z.string().min(1).max(400)).min(1).max(5),
});

export type SynthesizedPatterns = z.infer<typeof synthesizedPatternsSchema>;

// ── Tool definition (sent to Anthropic) ─────────────────────────────────

export const SYNTHESIZE_PATTERNS_TOOL: Tool = {
  name: "synthesize_patterns",
  description:
    "Surface the patterns in a person's recent weekly reviews. Three buckets: themes (recurring threads), tensions (gaps between intention and action, or unresolved frictions), openings (concrete doors the reviews quietly reveal). Speak in short, specific sentences that use the person's actual language.",
  input_schema: {
    type: "object",
    properties: {
      themes: {
        type: "array",
        description:
          "1-5 recurring threads across the weeks. Each is one short sentence. Specific, not generic.",
        minItems: 1,
        maxItems: 5,
        items: { type: "string", minLength: 1, maxLength: 400 },
      },
      tensions: {
        type: "array",
        description:
          "0-5 tensions: gaps between what they say they'll do and what they do, or frictions they haven't resolved. Empty array is acceptable if there are none.",
        maxItems: 5,
        items: { type: "string", minLength: 1, maxLength: 400 },
      },
      openings: {
        type: "array",
        description:
          "1-5 openings the reviews reveal — doors forward, quiet wins worth naming, concrete next moves the data suggests.",
        minItems: 1,
        maxItems: 5,
        items: { type: "string", minLength: 1, maxLength: 400 },
      },
    },
    required: ["themes", "tensions", "openings"],
  },
};
