/*
 * Weekly essay prompts (task 6.9). Verbatim port of the prototype's
 * `generateEssay` prompt pair from the original prototype:2472`.
 * Model: Sonnet (D15); streaming (D9). Output: 300-500 words of literary
 * prose (no headers/bullets) with a crisp orientation for the week ahead.
 *
 * Shape:
 *   - `WEEKLY_ESSAY_SYSTEM_PROMPT` is the stable prefix cached per D10.
 *   - `buildWeeklyEssayUserPrompt` composes practiceContext + the week
 *     snapshot into the template the prototype used byte-for-byte. The
 *     week snapshot is already produced by composeWeekSnapshot in
 *     claude/context.ts — this module just formats it for the prompt.
 *
 * Voice guardrails worth preserving verbatim (don't drift):
 *   - "Draw from the data and their own words both" — both-minds rule.
 *   - "Acknowledge what happened without flattery" — honest register.
 *   - "Name patterns that the data alone or the words alone might miss" —
 *     the whole point; the coach earns its keep by connecting modalities.
 *   - "End with one crisp orientation for the week ahead" — output rule.
 *   - "No headers, no bullets, no lists — flowing prose only" — shape rule.
 */

import type { WeekSnapshot } from "@/lib/claude/context";

export const WEEKLY_ESSAY_SYSTEM_PROMPT =
  "You are a thoughtful, literary coach writing a brief essay reflecting on a week of someone's practice. Draw from the data and their own words both. Acknowledge what happened without flattery. Name patterns that the data alone or the words alone might miss. End with one crisp orientation for the week ahead. Write 300-500 words. Literary, direct, caring but not soft. No headers, no bullets, no lists — flowing prose only. Write as if you've read their journal and the spreadsheet both.";

export interface WeeklyEssayUserPromptArgs {
  /** Composer output of `composePracticeContext` — identities, habits, reviews, vitals. */
  practiceContext: string;
  snapshot: WeekSnapshot;
  /** Human label, e.g. "Week of April 13" — produced by formatWeekLabel. */
  weekLabel: string;
}

export function buildWeeklyEssayUserPrompt(args: WeeklyEssayUserPromptArgs): string {
  const habitLines = args.snapshot.habits
    .map(
      (h) =>
        `- ${h.name} (${h.freq}): ${h.completions}/${h.scheduled} · ${h.pct}%${
          h.topSkip ? ` · top skip reason: ${h.topSkip}` : ""
        }`,
    )
    .join("\n");

  const reviewLines =
    args.snapshot.reviews.length > 0
      ? args.snapshot.reviews
          .map((r) => {
            const bits: string[] = [];
            if (r.didWell) bits.push(`well: "${r.didWell}"`);
            if (r.fellShort) bits.push(`short: "${r.fellShort}"`);
            if (r.tomorrow) bits.push(`tomorrow: "${r.tomorrow}"`);
            return `${r.dateKey}: ${bits.join(" | ")}`;
          })
          .join("\n")
      : "(none)";

  const weeklyReviewBlock = args.snapshot.weeklyReview
    ? `Weekly review answers:\n${Object.entries(args.snapshot.weeklyReview.answers)
        .filter(([, a]) => typeof a === "string" && a.trim().length > 0)
        .map(([q, a]) => `${q}\n  "${a}"`)
        .join("\n\n")}`
    : "(no weekly review yet)";

  const protocolBlock = args.snapshot.protocol
    ? `Active protocol: ${args.snapshot.protocol.title}`
    : "";

  return [
    args.practiceContext,
    "",
    `THE WEEK IN QUESTION (${args.weekLabel}):`,
    "",
    "Habits:",
    habitLines,
    "",
    "Daily reviews this week:",
    reviewLines,
    "",
    weeklyReviewBlock,
    "",
    protocolBlock,
    "",
    "Now write the essay.",
  ]
    .filter((line, i, arr) => {
      // Collapse double-blank lines to single when the variable block
      // above it is empty (protocolBlock in particular). Preserves the
      // prototype's cadence without awkward `\n\n\n` runs.
      if (line !== "") return true;
      return arr[i - 1] !== "";
    })
    .join("\n");
}
