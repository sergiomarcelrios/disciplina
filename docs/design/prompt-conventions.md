# Prompt Conventions

How Claude prompts are organized, tested, and evolved in this codebase. Read alongside `docs/design/decisions.md` (**D8** tool use, **D9** streaming, **D10** caching, **D15** models) and `ARCHITECTURE.md` §5.

---

## Where prompts live

All prompts live in `src/lib/prompts/`, one file per call site:

```
src/lib/prompts/
  onboarding.ts          // turn + synthesis
  coach.ts               // coach system + quick-asks
  session-plan.ts        // generate + revise
  weekly-essay.ts
  passage.ts
  pattern-synthesis.ts
  new-identity-habits.ts
  routine-design.ts
  stack-design.ts
  protocol-design.ts
```

Each file exports named constants and/or template functions. Everything is typed.

---

## Anatomy of a prompt module

```ts
// src/lib/prompts/session-plan.ts

import type { UserProfile, Habit } from "@prisma/client";

/** Stable across all calls. Injected with coachingTone + coachingNote. */
export function sessionPlanSystemPrompt(profile: UserProfile): string {
  const tone = profile.coachingTone ?? "balanced";
  const note = profile.coachingNote ?? "";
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

/** Per-call user prompt. Composes habit context. */
export function sessionPlanUserPrompt(
  habit: Habit,
  profile: UserProfile,
  opts?: { mode: "generate" } | { mode: "revise"; existing: string; newContext: string },
): string {
  const lines: string[] = [`Practice: ${habit.name}`];
  if (habit.durationMinutes) lines.push(`Duration: about ${habit.durationMinutes} minutes`);
  if (habit.why) lines.push(`Why it matters: ${habit.why}`);
  // ... rest of composition
  if (opts?.mode === "revise") {
    lines.push(
      "",
      `The existing plan was:`,
      `"${opts.existing}"`,
      "",
      `The person has added this context:`,
      `"${opts.newContext.trim()}"`,
      "",
      `Write a revised plan that respects the new context. Same rules.`,
    );
  } else {
    lines.push("", `Write the plan for this one session now.`);
  }
  return lines.join("\n");
}
```

---

## Conventions

### Voice

All prompts follow the literary register:

> Plain. No pep talks, no questions, no sign-off. Speak directly to the person.

This is not a style preference — it's load-bearing for the product. Deviating produces outputs that feel out of place. If you find yourself writing "you got this" or "I'm excited to help you", stop.

### Injection sites

- **System prompt** = stable across a session: personality, tone, rules. Cacheable per **D10**.
- **User prompt** = per-call variables: habit context, current date, user input.
- **Structure** = tool-use schema (for JSON) or explicit instruction (for prose).

Never put per-call variables in the system prompt — it destroys prompt caching.

### Coaching tone injection

`profile.coachingTone` is injected into system prompts for:

- `coach.ts` (fixes prototype gap)
- `session-plan.ts`
- `onboarding.ts` (the interview, via system guidance)

`profile.coachingNote` is injected into user prompts or system prompts for the same three.

**Not injected into:** one-shot synthesis calls (new-identity-habits, routine, stack, protocol) — those produce structured data, tone doesn't apply to JSON.

### Tool-use schemas

For every structured-output call, the tool schema mirrors the Prisma/Zod types. Example:

```ts
// new-identity-habits.ts

export const suggestHabitsTool = {
  name: "suggest_habits",
  description: "Return 3–5 habits a person could practice to build the given identity.",
  input_schema: {
    type: "object",
    properties: {
      habits: {
        type: "array",
        minItems: 3,
        maxItems: 5,
        items: {
          type: "object",
          required: ["name", "type", "frequency", "why", "howToStart", "keepGoing"],
          properties: {
            name: { type: "string" },
            type: { enum: ["boolean", "quantitative"] },
            unit: { type: ["string", "null"] },
            target: { type: ["number", "null"] },
            frequency: {
              /* discriminated union */
            },
            durationMinutes: { type: ["integer", "null"] },
            why: { type: "string" },
            howToStart: { type: "string" },
            keepGoing: { type: "string" },
          },
        },
      },
    },
    required: ["habits"],
  },
} as const;
```

Server-side zod validation runs on the tool-use input as a second layer of safety.

### Prompt caching markers

Anthropic prompt caching (**D10**) applies `cache_control: { type: 'ephemeral' }` at the end of a stable prefix. Convention:

```ts
await callClaudeMessages({
  model: MODELS.coach,
  systemPrompt: [
    { type: 'text', text: coachSystemPrompt(profile, practiceContext) },
    { type: 'text', text: '', cache_control: { type: 'ephemeral' } }, // breakpoint
  ],
  messages: [...],
  stream: true,
});
```

Cache breakpoints apply only to prefixes ≥ 1024 tokens. Below that they're no-ops (Anthropic ignores them).

**Freeze the cached prefix at session open** via `useMemo` or server-side session-scoped cache. Rebuilding per request destroys the hit rate.

### Streaming vs non-streaming

- **Prose** (coach, session plan, weekly essay, passage, synthesis when prose): streaming per **D9**.
- **Structured** (tool use calls): non-streaming. The full JSON comes back once.

Streaming Route Handlers return `Response` with a `ReadableStream`; clients consume via Vercel AI SDK's `useChat` or a thin custom hook.

---

## Snapshot tests

Per parallel-track P.8, every prompt template is snapshot-tested.

```ts
// tests/prompts/session-plan.test.ts

import { test, expect } from "vitest";
import { sessionPlanSystemPrompt, sessionPlanUserPrompt } from "@/lib/prompts/session-plan";
import { mockHabit, mockProfile } from "@/tests/fixtures";

test("session plan system prompt — balanced tone", () => {
  expect(sessionPlanSystemPrompt(mockProfile({ coachingTone: "balanced" }))).toMatchSnapshot();
});

test("session plan user prompt — generate mode", () => {
  expect(sessionPlanUserPrompt(mockHabit(), mockProfile(), { mode: "generate" })).toMatchSnapshot();
});
```

Snapshots commit into `__snapshots__/`. A prompt change produces a diff that a reviewer must accept deliberately. This is how we preserve the editorial voice across the port and beyond.

---

## Evolving a prompt

1. Open a PR.
2. Edit the prompt.
3. Run tests — snapshots fail.
4. Review the snapshot diff carefully. Does the new output preserve the voice?
5. Update snapshot (`vitest -u`).
6. Commit with message: `prompt change: <what + why>`.

---

## Prompt quality audit

Once per month (or before each launch milestone):

1. Sample 20 recent real Claude responses per route from the `LlmCall` table.
2. Read them. Grade each:
   - Does it match the voice?
   - Does it use the user's actual identity/habit names?
   - Is it the right length?
3. If quality dropped, inspect recent prompt changes for the regression.
4. Track in `docs/ops/prompt-quality.md` (create as needed).

---

## Status

Drafted pre-Phase 4. Prompt modules populate as Phase 4, 5, 6 ship.
