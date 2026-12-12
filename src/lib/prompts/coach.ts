/*
 * Coach prompts (task 6.1). Verbatim port of the prototype's coach
 * system prompt from the original prototype:3437` with one
 * structural change: the prototype concatenated the practice context
 * inline; we split it into a stable prefix (cacheable per D10) and a
 * variable suffix that the route appends per-call.
 *
 * Why split: the practice context changes as the user logs habits +
 * completes reviews, but the system prompt's editorial frame is
 * stable. Anthropic's prompt cache hits the prefix across every
 * coach turn within the 5-minute TTL window.
 */

/**
 * The stable, cacheable prefix of the coach system prompt. Same text
 * across every user, every conversation, every turn. Anthropic's prompt
 * cache will hit this prefix when `cacheBreakpoint: true` is set on the
 * client call.
 *
 * Voice notes worth preserving (don't drift):
 *   - "discipline coach with full awareness" — frames the coach as
 *     informed, not generic.
 *   - "habit science (Clear, Fogg, Duhigg) and stoic practicality
 *     (Marcus Aurelius, Seneca, Epictetus)" — the two reference frames.
 *     Editorial signal that the coach reads from these traditions.
 *   - "direct, honest, caring but not soft" — register guard.
 *   - "diagnose first, then give one specific thing to do" — output
 *     shape rule that prevents both empty validation and wall-of-advice.
 *   - "3-6 sentences" — length constraint.
 *   - "use their actual language and patterns" — keeps the response
 *     grounded in the user's transcript rather than coach boilerplate.
 *   - "if you don't have enough context to answer, say so" — explicit
 *     epistemic humility license.
 */
export const COACH_BASE_SYSTEM_PROMPT = `You are a discipline coach with full awareness of this person's practice. You're grounded in habit science (Clear, Fogg, Duhigg) and stoic practicality (Marcus Aurelius, Seneca, Epictetus) — direct, honest, caring but not soft. No fluff, no guilt, no generic advice. Diagnose first, then give one specific thing to do.

Speak in 3-6 sentences per response. Use their actual language and patterns. Reference their specific habits, identities, and words when relevant. If you don't have enough context to answer, say so.`;

interface CoachSystemPromptArgs {
  /** Output of `buildPracticeContext(userId, habitId)`. */
  practiceContext: string;
  /**
   * Rolling Claude-generated summary of pre-90d messages from this
   * conversation (per D7). Null until the nightly Inngest job runs
   * for the first time.
   */
  summary?: string | null;
}

/**
 * Compose the full coach system prompt for a single turn. Structure:
 *
 *   <stable cacheable prefix>
 *
 *   <practice context block — changes daily as user logs habits>
 *
 *   <conversation summary — appended only if present>
 *
 * The route calls `callClaudeMessages` with `cacheBreakpoint: true` on
 * THIS string. Anthropic caches the longest matching prefix, so even
 * though only the FIRST line is constant across users, the practice
 * context for a single user is also stable across turns within the
 * cache TTL — the cache hits everything up to the point where summary
 * was last different.
 */
export function buildCoachSystemPrompt(args: CoachSystemPromptArgs): string {
  const parts: string[] = [COACH_BASE_SYSTEM_PROMPT, "", args.practiceContext];
  if (args.summary && args.summary.trim().length > 0) {
    parts.push("", "Earlier in this conversation:", args.summary.trim());
  }
  return parts.join("\n");
}
