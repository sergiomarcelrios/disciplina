/*
 * Passage prompts (task 6.5). Verbatim port of the prototype's
 * `requestPassage` prompt pair from the original prototype:2188`.
 * The route uses Haiku (D15) + streaming — small, fast, frequent.
 *
 * Structure mirrors session-plan: one stable system prompt (cacheable),
 * one per-call user prompt composed from the user's identities, active
 * habits, and derived situation tag.
 *
 * Voice constraints worth preserving (don't drift):
 *   - "wise, literary voice. Disciplined, not preachy" — register guard
 *     that keeps this distinct from the discipline coach's direct voice.
 *   - "Respond with only the passage itself, no preamble" — prevents
 *     wrapper prose that would read as machine-generated.
 *   - "2-4 sentences" + "End with — [Source]" — shape rules the UI
 *     depends on (the default wisdom pool uses the same source-dash
 *     convention, so the two modes render identically).
 *
 * The situation tag (`beginning` | `consistent` | `struggling` | `default`)
 * is produced by `src/lib/constants/wisdom.ts#deriveSituation` and shared
 * across the Haiku prompt and the WISDOM_LIBRARY default picker. A single
 * concept → one derivation.
 */

import type { WisdomSituation } from "@/lib/constants/wisdom";

export const PASSAGE_SYSTEM_PROMPT =
  "You are a wise, literary voice. Disciplined, not preachy. Respond with only the passage itself, no preamble.";

export interface PassageUserPromptArgs {
  /** Names of the user's identities, in display order. Empty when none. */
  identities: readonly string[];
  /** Names of the user's active (non-paused) habits. Empty when none. */
  activeHabits: readonly string[];
  /** Situation tag derived from habit count + 7d consistency. */
  situation: WisdomSituation;
}

/**
 * Compose the per-call user prompt. Byte-identical to the prototype's
 * template string — the format is part of the cached prefix that
 * Anthropic's caching hits for users who request passages repeatedly
 * within the 5-minute TTL.
 */
export function buildPassageUserPrompt(args: PassageUserPromptArgs): string {
  const identities = args.identities.join("; ");
  const habits = args.activeHabits.join(", ");
  return [
    `Identities: ${identities}. Active habits: ${habits}. Situation: ${args.situation}.`,
    "",
    "Offer a single short passage (2-4 sentences) from Stoic philosophy, habit science, or practical wisdom. End with — [Source].",
  ].join("\n");
}
