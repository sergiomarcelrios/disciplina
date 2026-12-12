/*
 * Session-plan prompts (task 4.11). Two functions, one stable system
 * prompt + a per-call user prompt, per the patterns in
 * docs/design/prompt-conventions.md.
 *
 * The system prompt injects the user's `coachingTone` AND `coachingNote`
 * — fixes the prototype gap where `coachingNote` wasn't reaching the
 * session-plan call site. ARCHITECTURE.md §5 and decisions.md flag this
 * as an explicit fix.
 *
 * Frozen at modal open via useMemo on the consumer side (D10) so prompt
 * caching's stable prefix actually hits — recomputing per render would
 * change the prefix and break cache reads.
 */

import type { HabitDto } from "@/lib/schemas/api-today";
import type { ProfileForContext } from "@/lib/claude/context";

/** Minimum profile shape the system prompt reads — narrows the dependency. */
export type SessionPlanProfile = Pick<ProfileForContext, "coachingTone" | "coachingNote">;

/**
 * Stable across all session-plan calls for a given user. Composes their
 * coaching tone preference + any free-text note about how to be coached.
 *
 * Editorial constraints: 2 to 4 sentences, no pep talks, no questions,
 * no sign-off, plain. Matches the prototype's voice exactly.
 */
export function sessionPlanSystemPrompt(profile: SessionPlanProfile | null): string {
  const tone = profile?.coachingTone ?? "balanced";
  const note = profile?.coachingNote?.trim() ?? "";
  return [
    `You are a precision coach. Someone is about to begin one practice session.`,
    `Write a brief, specific plan — what to actually do, step by step.`,
    `2 to 4 sentences. Coaching tone: ${tone}.`,
    `Plain. No pep talks, no questions, no sign-off. Speak directly to the person.`,
    note ? `\nNote about this person: ${note}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Composition of habit-specific lines that appear in every user prompt. */
function habitContextBlock(habit: HabitDto, narrative: string | null): string {
  const lines: string[] = [`Practice: ${habit.name}`];
  if (habit.durationMinutes) lines.push(`Duration: about ${habit.durationMinutes} minutes`);
  if (habit.why) lines.push(`Why it matters: ${habit.why}`);
  if (habit.howToStart) lines.push(`How to begin: ${habit.howToStart}`);
  if (habit.keepGoing) lines.push(`Keep going: ${habit.keepGoing}`);
  if (narrative) lines.push(`Background: ${narrative}`);
  return lines.join("\n");
}

interface SessionPlanUserPromptArgs {
  habit: HabitDto;
  /** From UserProfile.narrative — the user's onboarding self-story. */
  narrative?: string | null;
  mode: "generate" | "revise";
  /** Required when mode === "revise". */
  existingPlan?: string;
  /** Required when mode === "revise". The user's added-context paragraph. */
  newContext?: string;
}

export function sessionPlanUserPrompt(args: SessionPlanUserPromptArgs): string {
  const ctx = habitContextBlock(args.habit, args.narrative ?? null);
  if (args.mode === "revise") {
    return [
      ctx,
      "",
      "The existing plan was:",
      `"${args.existingPlan ?? ""}"`,
      "",
      "The person has added this context about today:",
      `"${(args.newContext ?? "").trim()}"`,
      "",
      "Write a revised plan that respects the new context. Same rules — 2 to 4 sentences, plain, no sign-off.",
    ].join("\n");
  }
  return `${ctx}\n\nWrite the plan for this one session now.`;
}
