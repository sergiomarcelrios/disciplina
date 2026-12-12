/*
 * Supplement stack goals — the optimization axes a user can select when
 * asking for a new stack. Ported verbatim from prototype §STACK_GOALS.
 *
 * Kept small on purpose: more goals → longer prompts → less-focused
 * Claude output. The prototype chose these five specifically because
 * each maps to a distinct supplement-evidence cluster.
 */

export interface StackGoalDef {
  id: string;
  label: string;
  desc: string;
}

export const STACK_GOALS: readonly StackGoalDef[] = [
  { id: "cognition", label: "Cognition & focus", desc: "mental performance, clarity" },
  { id: "sleep", label: "Sleep quality", desc: "fall asleep faster, deeper rest" },
  {
    id: "recovery",
    label: "Physical recovery",
    desc: "muscle repair, training capacity",
  },
  { id: "mood", label: "Mood & stress", desc: "nervous system balance" },
  {
    id: "foundational",
    label: "Foundational health",
    desc: "what most humans should take",
  },
] as const;

export const STACK_GOAL_IDS = STACK_GOALS.map((g) => g.id);
