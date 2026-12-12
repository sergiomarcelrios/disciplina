/*
 * Five questions for the weekly review (task 6.10). Verbatim port of
 * the prototype's `WEEKLY_PROMPTS` array (the original prototype:863`).
 *
 * Stored as the keys of `WeeklyReview.answers` (Json column) — order
 * matters for display, identity matters for storage. Don't reword in
 * place: existing rows reference the exact strings as JSON keys, so
 * changing a prompt would orphan its prior answers across the table.
 * If the editorial intent of a question changes substantively, add a
 * new prompt and migrate.
 */
export const WEEKLY_PROMPTS = [
  "What did I build this week?",
  "Where did I drift from who I want to become?",
  "What pattern is worth naming?",
  "What gave me energy? What drained me?",
  "What is one specific thing I will do differently next week?",
] as const;

export type WeeklyPrompt = (typeof WEEKLY_PROMPTS)[number];
