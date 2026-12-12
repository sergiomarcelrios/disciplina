/*
 * Pattern synthesis prompts (task 6.7). Re-frames the prototype's daily-
 * review synthesis (the original prototype:2197`) for weekly
 * reviews — the port reads 4-8 recent weekly review rows instead of the
 * prototype's last-14 daily reviews.
 *
 * The structured output changes intentionally:
 *   Prototype: { themes, shifts, blindSpots, wins }
 *   Port:      { themes, tensions, openings }
 *
 * Rationale: weekly reviews already have a built-in "this week vs last
 * week" comparison (the `What pattern is worth naming?` prompt), so the
 * prototype's daily-review "shifts" bucket no longer earns its own slot.
 * Tensions subsume "blind spots" + non-trivial shifts; openings subsume
 * "quiet wins" + "doors the data suggests." Three tighter buckets render
 * cleaner at the Reflection surface while preserving the same editorial
 * signal.
 *
 * Voice notes worth preserving:
 *   - "care and literary attention" — reader stance, not analytic.
 *   - "use their actual language" — anchor the output in user words,
 *     not coach boilerplate.
 *   - "specific" — enemy of generic wellness prose.
 */

export const PATTERNS_SYSTEM_PROMPT =
  "You're reading a person's weekly reviews with care and literary attention. Surface what matters — themes they keep returning to, tensions between intention and action, openings that the reviews quietly reveal. Be specific and use their actual language. Invoke the synthesize_patterns tool with your findings; do not respond with prose.";

export interface WeeklyReviewForPatterns {
  /** ISO Monday "YYYY-MM-DD" — the week the review covers. */
  weekKey: string;
  /** Question → answer pairs from WEEKLY_PROMPTS. Null/empty filtered upstream. */
  answers: Record<string, string | null>;
}

/**
 * Compose the user prompt: a readable transcript of 4-8 weekly reviews
 * that Claude reads top-to-bottom before invoking the tool.
 *
 * Order: most recent first, so the freshest signal lands at the top
 * where Claude's attention weighting is strongest. Weeks with no
 * non-empty answers are filtered out — including them as "(blank)"
 * adds noise without signal.
 */
export function buildPatternsUserPrompt(reviews: readonly WeeklyReviewForPatterns[]): string {
  const sorted = [...reviews].sort((a, b) => b.weekKey.localeCompare(a.weekKey));
  const rendered: string[] = [];
  for (const review of sorted) {
    const lines: string[] = [];
    for (const [question, answer] of Object.entries(review.answers)) {
      const trimmed = (answer ?? "").trim();
      if (trimmed.length === 0) continue;
      lines.push(`${question}`);
      lines.push(`  "${trimmed}"`);
    }
    if (lines.length === 0) continue;
    rendered.push(`Week of ${review.weekKey}:\n${lines.join("\n")}`);
  }

  const body = rendered.length > 0 ? rendered.join("\n\n") : "(no weekly review content available)";
  return `Weekly reviews (most recent first):\n\n${body}\n\nInvoke synthesize_patterns with your findings.`;
}
