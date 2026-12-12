# Disciplina — Locked Design Decisions

Foundational choices made before Phase 0 begins. Each is expensive to reverse. Read this file at the start of every phase; cite a decision by number when a task depends on it.

---

## For Claude Code: update protocol

**Changes to any decision require updating this file and every doc that depends on it in the same commit.** Never edit a single-source-of-truth decision here without propagating.

When revising a decision:

1. Keep the original entry, struck through.
2. Add a **Revised** entry directly below it with the date, the new choice, and a one-sentence reason.
3. Search the repo for the decision number (e.g. `D13`) and update dependents.
4. Note the revision in `PROGRESS.md` under "Decisions made during the port."

Reopening a locked decision without cause is a code smell. Do it only when a concrete problem demands it.

---

## D1. Rendering posture — RSC for reads, client components for mutations

**Decision.** Pages under `/app/(app)/*` are React Server Components by default. They fetch data server-side via Prisma, render initial HTML, and pass data as props to client components. Mutations, modals, live-ticking, and any browser-API access live in `"use client"` islands. Runners (Focus, Routine, Onboarding) are client-only full-page routes.

**Rationale.** This is Next.js App Router's idiomatic pattern and its highest-leverage capability. Server-side data fetching eliminates the initial-load waterfall; client islands keep interactivity snappy; the pattern composes cleanly with TanStack Query for client-initiated re-fetches. Starting fully-client and retrofitting SSR is painful; starting RSC and carving out client islands is the natural grain.

**Alternatives considered.**

- _Fully client-side._ Simpler port from the prototype (which is fully client) but gives up initial-render performance and locks you out of streaming RSC benefits later.
- _Hybrid with React Query dehydration._ Most flexible but highest complexity. Overkill for a single-user-at-a-time app.

**Revisit if.** You find yourself wrapping most pages in `"use client"` because of prop drilling — that's a signal the RSC split isn't paying for itself. Unlikely with discipline.

**Dependents.** TASKS 2.x (every `/app/(app)/*/page.tsx`), the workspace-fetch pattern (D below), all API route design.

---

## D2. Database + branching — Neon Postgres with branch-per-PR preview databases

**Decision.** Postgres hosted on **Neon**. Production on `main`; every pull request creates an ephemeral database branch; local dev on a personal branch. Migrations managed via Prisma Migrate.

**Rationale.** Neon's database branching is the single best reason to pick it for this project. A PR that touches schema gets its own isolated DB — no more "migrations pass locally, fail in prod because staging drifted." Neon's serverless-friendly connection model also avoids the Prisma-in-serverless connection-exhaustion problem that plagues Vercel + RDS/raw Postgres deployments.

**Alternatives considered.**

- _Supabase._ Excellent all-in-one (auth + storage + realtime) but forces you into their ecosystem. We want NextAuth + R2 + Inngest as separate concerns; Supabase's tight coupling is a net cost here.
- _Railway Postgres._ Clean but no branching. Would require manually maintaining a staging DB.
- _Planetscale._ MySQL, not Postgres. Ruled out because Prisma's Postgres ecosystem is stronger.

**Revisit if.** Neon's free/pro tier pricing becomes punitive at your user count, or if cold-start latency on their serverless driver exceeds ~500ms p95 consistently.

**Dependents.** TASKS 0.11–0.13 (Prisma init), 1.13 (first migration), 12.11 (production deploy).

---

## D3. Background jobs — Inngest for scheduled + event-driven jobs

**Decision.** **Inngest** handles all scheduled and event-driven background work: per-user habit reminder pushes (Phase 8), weekly essay generation nudges (Phase 6), health-provider daily sync (Phase 11b/c). Code lives in `/app/api/inngest/route.ts`.

**Rationale.** Inngest schedules **per-user jobs at specific times** rather than requiring a central cron that polls the DB every minute. For habit reminders this is the right primitive — when a habit is saved with `scheduledTime`, an Inngest step schedules the push job at exactly that time in the user's timezone. Retries, dead-letter queues, step replay, and observability are built in. The developer experience is excellent.

**Alternatives considered.**

- _Vercel Cron._ Fine for coarse-grained scheduled work (daily health sync), but per-minute polling for habit reminders scales poorly and pushes complexity (timezone math, deduplication) into app code.
- _Upstash QStash._ Simpler but less capable; no native step functions, weaker observability.
- _Trigger.dev._ Direct competitor to Inngest; roughly equivalent feature set. Inngest has slightly better Next.js integration docs.

**Revisit if.** Inngest pricing scales badly for your volume (unlikely unless you're firing >1M events/month).

**Dependents.** TASKS 8.8/8.9 (push delivery — replacing cron poll), 6.7 (weekly essay scheduling), 11b/c (health syncs).

---

## D4. Connection pooler — Neon's built-in transaction-mode pooler

**Decision.** Connect Prisma to Neon via its **transaction-mode pgBouncer-compatible pooler** (the `?pgbouncer=true&connection_limit=1` connection string pattern). No separate pgBouncer, no Prisma Accelerate.

**Rationale.** Serverless + Prisma + raw Postgres is the #1 production failure mode in this stack. Neon's built-in pooler solves it without adding moving parts or paid dependencies. Transaction mode is compatible with Prisma (session-mode prepared statements are the one gotcha; avoid them). One connection string change gets you working pooling.

**Alternatives considered.**

- _Prisma Accelerate._ Paid, adds latency, overkill for this traffic profile.
- _Separate pgBouncer deployment._ More control but not worth the ops overhead.
- _Raw connection._ Will exhaust connections under load in serverless.

**Revisit if.** You see connection-count alarms from Neon, or query-plan issues that trace to disabled prepared statements.

**Dependents.** TASKS 0.12 (DATABASE_URL config), 1.13+ (every Prisma query path).

---

## D5. Tailwind — v4 with CSS-first config

**Decision.** **Tailwind v4** (shipped by default with Next 15). Theme tokens defined in `globals.css` via `@theme { --color-bg: #0d0c0a; ... }` rather than `tailwind.config.ts`. All 11 color tokens and both font families defined this way.

**Rationale.** v4 is the current default; there is no reason to start on v3. The CSS-first config reads more naturally and composes with CSS variables for runtime theming (which we may want later). The `@theme` directive makes tokens automatically available as utilities (`bg-bg`, `text-accent`) and as CSS vars (`var(--color-bg)`) simultaneously — both needed (utilities for rapid component work, CSS vars for inline styles during the prototype port).

**Alternatives considered.**

- _Tailwind v3._ More plugin ecosystem maturity but you'd be migrating in six months anyway. Start on v4.
- _CSS Modules or vanilla-extract._ Too heavy for the prototype's inline-style idiom; would slow the port.

**Revisit if.** A critical plugin or library breaks on v4 with no workaround.

**Border-token rename.** The `C.borderLight` token in the prototype clashes awkwardly with Tailwind's `border-*` utility prefix. Rename to **`rule`** for the default border and **`ruleLight`** for the lighter variant. Apply everywhere in the port.

**Dependents.** TASKS 0.7 (theme config), 0.9 (globals.css), 2.1/2.2 (token exports), all component work.

---

## D6. Week convention — Monday-start, ISO 8601

**Decision.** Weeks start **Monday**. `weekKey` returns the ISO-8601 Monday of that week as `"YYYY-MM-DD"`. Day-of-week indices are ISO: Monday=1, Tuesday=2, …, Sunday=7. `scheduledTimeByDay` keys use these values.

**Rationale.** The prototype's Sunday-start convention (from JS's `Date.getDay()`) is a bug-for-bug port of a quirk, not a product decision. Most users' mental model of "this week" starts Monday. ThisWeekView's seven-day grid with Monday on the left will feel more natural than one with Sunday. ISO weeks are unambiguous and supported natively by `date-fns`, `@js-temporal/polyfill`, and Postgres.

**Alternatives considered.**

- _Sunday-start (prototype default)._ Matches US locale norms, matches prototype code. Rejected because the prototype inherited this from `Date.getDay()`, not from deliberate design; easier to fix at port time than post-launch.
- _Configurable per user._ Overkill; adds edge cases everywhere. The three users who care about Sunday-start can tolerate Monday.

**Revisit if.** Multiple users complain. Unlikely.

**Implementation.** Replace the prototype's `weekKey` math (line 230) with a Monday-anchored equivalent. Keep `Date.getDay()` usage isolated to one helper that converts JS day-of-week to ISO day-of-week. Document the conversion.

**Dependents.** TASKS 3.1 (dates helper), 10.1 (week schedule), ARCHITECTURE.md §3 (fix claim).

---

## D7. Coach conversation history — persisted server-side, 90-day detail retention

**Decision.** Coach conversations persist server-side in a `CoachConversation` + `CoachMessage` pair of tables, keyed by `(userId, conversationId)`. A user may have multiple named conversations. Full message history is retained for 90 days; older messages are replaced by a Claude-generated rolling summary stored on the conversation row. Conversations are never shared between users.

**Rationale.** The prototype's ephemeral (lost-on-modal-close) model is a convenience of the single-file artifact, not a design goal. Real users return to the coach and want to continue a thread. Persistence enables "start a new conversation" as an affordance (rather than the default), and enables cross-session continuity. The 90-day + summary hybrid bounds storage and prompt size while preserving long-arc awareness.

**Alternatives considered.**

- _Ephemeral (prototype default)._ Lighter but loses the contemplative-companion value prop. Rejected.
- _Full unbounded retention._ Token cost compounds; eventually hits context window. Rejected.
- _Sliding window only (no summary)._ Cheaper to implement but loses the memory that distinguishes the coach from generic GPT. Summary preserves it.

**Retention and privacy.** Summary generation uses the same coach model (D15). Summaries are computed nightly for any conversation with messages older than 90 days. Users can delete a conversation at any time; deletion cascades to messages and summary.

**Dependents.** TASKS 1.5 (Prisma schema addition), 6.1/6.2 (coach API + modal), P7 (retention cron as Inngest job).

---

## D8. Structured outputs — Anthropic tool use for every JSON call

**Decision.** Every Claude call that expects structured output uses **Anthropic tool use** (function calling). Define one tool per call site with a strict JSON schema. No `parseJSON(raw)` fences-stripping pattern anywhere in the port.

**Applies to seven call sites:**

1. Onboarding synthesis → `synthesize_profile`
2. New identity habits → `suggest_habits`
3. Routine generation → `design_routine`
4. Supplement stack → `design_stack`
5. Protocol design → `design_protocol`
6. Pattern synthesis → `synthesize_patterns`
7. Any future structured call.

**Non-structured (prose) calls remain as-is:** coach turns, session plan, weekly essay, passage.

**Rationale.** Tool use is provider-native structured output. Claude returns validated JSON in a dedicated field; no stripping fences, no parse failures, no "here's your JSON:" prepends. For long-tail edge cases (Claude returns wrong schema), zod validation at the server boundary gives belt-and-suspenders.

**Alternatives considered.**

- _`parseJSON(raw)` + zod._ The prototype's pattern. Fragile; brittle across 7 call sites; already failing in practice (agent audit confirmed).
- _JSON mode only._ Simpler than tool use but weaker schema enforcement. Tool use is a small step more code for a large step in reliability.

**Revisit if.** Tool use latency becomes problematic (it isn't, in practice — same roundtrip as prose).

**Dependents.** TASKS 4.10 (`callClaude` port), 5.3/5.4 (identity habits), 5.8 (onboarding synthesis), 6.5/6.6 (pattern synthesis), 9.4–9.6 (routine/stack/protocol).

---

## D9. Streaming — default for prose calls, non-streaming for tool use

**Decision.** **Stream** coach turns, session plan generation/revision, weekly essay, passage, and pattern synthesis when formatted as prose. Use Server-Sent Events from Next.js Route Handlers; consume with Vercel AI SDK's `useChat`-style hook or a thin custom hook. **Do not stream** tool-use calls (D8) — the entire JSON comes back once.

**Rationale.** Coach and essay responses take 10–50 seconds at Sonnet speeds. A non-streaming spinner-for-a-minute is bad UX; streaming gives the user a sense of progress and an opportunity to read as the text arrives. This is foundational for the app's editorial feel — prose should appear as prose, at a readable pace.

**Alternatives considered.**

- _Non-streaming everywhere._ Simpler to implement but markedly worse UX for the three slowest calls. Rejected.
- _Streaming for all calls, including JSON._ Streaming JSON-in-tool-use is supported by the SDK but parsing partial JSON is fiddly for little gain.

**Revisit if.** SSE infrastructure proves unstable on Vercel at your scale. Fallback would be long polling.

**Dependents.** TASKS 4.10 (`callClaude` infra), 4.11 (session plan), 6.1 (coach), 6.3 (passage), 6.5 (pattern synthesis), 6.7 (weekly essay).

---

## D10. Prompt caching — enabled for every call with a stable prefix ≥ 1024 tokens

**Decision.** Apply Anthropic prompt caching (`cache_control: { type: 'ephemeral' }`) at the end of every stable prompt prefix that exceeds 1024 input tokens. Specifically:

- **Coach** — cache after `buildPracticeContext(state, focusHabit)`. The practice context is stable for the duration of one conversation session and typically 1.5–3k tokens.
- **Onboarding** — cache after `ONBOARDING_SYSTEM_PROMPT` (stable across every turn in the interview).
- **Pattern synthesis** — cache after the historical-review block.

Freeze the cached prefix at session open via `useMemo`, don't rebuild per render (fixes the prototype's coach-drift bug).

**Rationale.** Caching cuts input-token cost ~90% and latency ~50% on cached hits. TTL is 5 minutes, which matches within-session continuation naturally. Coach conversations without caching will be expensive _and_ slow; with caching they're cheap and snappy.

**Alternatives considered.**

- _No caching._ Simpler, measurably more expensive. Rejected.
- _Cache every call._ Sub-1024-token calls don't cache (below Anthropic's minimum). Applying the marker is harmless but the savings are nil.

**Revisit if.** Anthropic changes TTL or pricing substantially.

**Dependents.** TASKS 4.10, 6.1, 5.7.

---

## D11. Time-series domain objects — Bloodwork, Protocol, SupplementStack are lists

**Decision.** `Bloodwork`, `Protocol`, and `SupplementStack` are **tables with history**, not 1:1 rows on User.

- `Bloodwork` — one row per draw. Fields: `id, userId, drawnAt: DateTime, values: Json, notes: String?, createdAt`.
- `Protocol` — one row per protocol. Fields: `id, userId, type, title, startedAt, completedAt: DateTime?, durationDays, content: Json, archivedAt: DateTime?`. "Active" = `completedAt IS NULL AND archivedAt IS NULL`.
- `SupplementStack` — one row per stack version. Fields: `id, userId, activeFrom: DateTime, activeTo: DateTime?, content: Json, createdAt`. "Current" = `activeTo IS NULL`.

**Rationale.** These are time-series domain objects in the product, even though the prototype stores them as singletons. Bloodwork is drawn quarterly — users want trendlines. Protocols run sequentially over time — users want history. Stacks evolve — the coach wants to correlate stack changes to outcomes. Making this change post-launch requires a migration, a backfill, and every piece of UI that reads these. Making it now is free.

**Alternatives considered.**

- _Singletons (prototype shape)._ Simpler short-term. Loses all historical value. Rejected.
- _Separate "current" and "history" tables._ More complexity for no added benefit over "`WHERE activeTo IS NULL`".

**Revisit if.** The history semantics become a performance hotspot (extremely unlikely at this scale).

**Dependents.** TASKS 1.7 (schema), 9.4–9.6 (practice view CRUD).

---

## D12. Many-to-many — explicit `HabitIdentity` join model

**Decision.** Habit↔Identity is modeled with an **explicit Prisma join model**, not the implicit `@relation` shorthand.

```prisma
model HabitIdentity {
  habit       Habit    @relation(fields: [habitId], references: [id], onDelete: Cascade)
  habitId     String
  identity    Identity @relation(fields: [identityId], references: [id], onDelete: Cascade)
  identityId  String
  createdAt   DateTime @default(now())
  isPrimary   Boolean  @default(false)

  @@id([habitId, identityId])
}
```

**Rationale.** Prisma's implicit M2M creates an underscore-prefixed join table that's awkward to query and can't hold metadata. Making the join explicit costs nothing and opens doors: "which identity is this habit primarily associated with?", "when was this habit added to this identity?", future analytics. The cascade behavior is also clearer when explicit.

**Alternatives considered.**

- _Implicit M2M._ Shorter schema line, loses queryability. Rejected.
- _`identityIds: String[]` on Habit (Postgres array)._ No referential integrity; a deleted identity leaves dangling IDs. Rejected.

**Revisit if.** You find you need more metadata on the relationship and the join model is insufficient.

**Dependents.** TASKS 1.3.

---

## D13. Date storage — UTC `Timestamptz` + `user.timezone` + derived `dateKey`

**Decision.** All timestamps in the database are stored as UTC `Timestamptz`. Every `User` row has a `timezone String` field (default from `Intl.DateTimeFormat().resolvedOptions().timeZone` at signup). Models that need day-precision uniqueness (`HabitLog`, `DailyReview`, `DailyMetrics`) have a generated `dateKey` column computed via a single helper:

```ts
function dateKeyFor(ts: Date, tz: string): string {
  return formatInTimeZone(ts, tz, "yyyy-MM-dd"); // date-fns-tz
}
```

**Rationale.** The prototype stores date keys as local-time strings derived from the runtime's timezone. This works in a single-user single-device app; it breaks the moment server and client disagree on timezone. A user in LA marking a habit at 11:30 PM must have that logged under their local date, not the server's UTC date. Storing UTC + user TZ + deriving keys at the boundary is the industry standard fix.

**Alternatives considered.**

- _Local-time strings (prototype default)._ Fatal timezone bugs. Rejected.
- _UTC-offset-stored timestamps (no user TZ)._ Works for single-TZ users; fails for travel, DST.
- _Postgres `DATE` type (no time)._ Loses hour/minute precision for `scheduledTime` enforcement. Keep `Timestamptz` for timestamps, derive `dateKey`.

**Revisit if.** A workflow requires authoritative "now" that's timezone-independent — e.g. a global leaderboard. None in this product.

**Library.** Use `date-fns-tz` (not raw JS `Date`) for all zone-aware operations. Banned in the codebase: raw `.getFullYear()`/`.getMonth()`/`.getDate()` for persistence. Allowed: for display only, and only inside `"use client"` components that know they're client-side.

**Dependents.** TASKS 1.1 (User schema), 1.4 (HabitLog), 1.5 (reviews), 3.1 (dates helper), 3.7+ (every API route that filters/groups by date), 8.8 (push reminder cron).

---

## D14. API date serialization — ISO UTC + `dateKey` strings, both, always

**Decision.** API responses include **both** forms:

- Timestamp fields (`createdAt`, `ts`, `takenAt`, `lastSeenAt`, etc.) serialize as **ISO 8601 UTC strings** (`"2026-04-17T22:30:15.123Z"`).
- Day-keyed fields (`date`, `dateKey`, `weekKey`) serialize as **`"YYYY-MM-DD"` strings**, already user-timezone-normalized server-side.

Clients never compute `dateKey` from a timestamp on their own; the server is the source of truth.

**Rationale.** Consistency eliminates a class of bugs. The server always knows the user's timezone (it's on the user row); the client doesn't need to. Making both forms explicit in every response avoids ambiguity.

**Alternatives considered.**

- _Timestamps only; clients derive dateKey._ Client ends up doing timezone math, probably wrong.
- _dateKey only; clients derive timestamps._ Loses precision for scheduling, creation ordering.

**Revisit if.** Payload size becomes an issue (it won't; these fields are small).

**Dependents.** API response types across the board; `src/lib/schemas/` zod definitions.

---

## D15. Model selection — Sonnet default, Opus rare, Haiku cheap; env-var overrides per route

**Decision.** One `src/lib/claude/models.ts` file holds the model-per-route mapping. Defaults in code; every default overridable per-environment via env vars so you can change a model without a code change or redeploy-with-rebuild.

```ts
// src/lib/claude/models.ts
import { env } from "@/lib/env";

const DEFAULTS = {
  coach: "claude-sonnet-4-6", // D7, D9, D10
  sessionPlan: "claude-sonnet-4-6", // D9
  onboardingTurn: "claude-sonnet-4-6", // conversational character matters
  onboardingSynthesis: "claude-opus-4-7", // one-shot, rare, highest value
  newIdentityHabits: "claude-sonnet-4-6", // D8
  routineDesign: "claude-sonnet-4-6",
  stackDesign: "claude-sonnet-4-6",
  protocolDesign: "claude-sonnet-4-6",
  weeklyEssay: "claude-sonnet-4-6", // D9
  patternSynthesis: "claude-sonnet-4-6", // D9, D10
  passage: "claude-haiku-4-5-20251001", // ~300 tokens, daily per user
} as const;

export type CallSite = keyof typeof DEFAULTS;

/**
 * Resolution order: per-route env var → global env var → DEFAULTS.
 * Resolved once at module load; Vercel redeploy applies env changes.
 */
export const MODELS: Record<CallSite, string> = {
  coach: env.CLAUDE_MODEL_COACH ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.coach,
  sessionPlan: env.CLAUDE_MODEL_SESSION_PLAN ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.sessionPlan,
  onboardingTurn:
    env.CLAUDE_MODEL_ONBOARDING_TURN ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.onboardingTurn,
  onboardingSynthesis:
    env.CLAUDE_MODEL_ONBOARDING_SYNTHESIS ??
    env.CLAUDE_MODEL_DEFAULT ??
    DEFAULTS.onboardingSynthesis,
  newIdentityHabits:
    env.CLAUDE_MODEL_NEW_IDENTITY_HABITS ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.newIdentityHabits,
  routineDesign:
    env.CLAUDE_MODEL_ROUTINE_DESIGN ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.routineDesign,
  stackDesign: env.CLAUDE_MODEL_STACK_DESIGN ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.stackDesign,
  protocolDesign:
    env.CLAUDE_MODEL_PROTOCOL_DESIGN ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.protocolDesign,
  weeklyEssay: env.CLAUDE_MODEL_WEEKLY_ESSAY ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.weeklyEssay,
  patternSynthesis:
    env.CLAUDE_MODEL_PATTERN_SYNTHESIS ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.patternSynthesis,
  passage: env.CLAUDE_MODEL_PASSAGE ?? env.CLAUDE_MODEL_DEFAULT ?? DEFAULTS.passage,
};

export const getModel = (site: CallSite): string => MODELS[site];
```

**Rationale.** Three concerns: (1) preserve prototype voice by defaulting to Sonnet; (2) spend thoughtfully (Opus rare, Haiku on the cheapest frequent call); (3) make per-route model changes trivial so experiments don't require code changes.

The three-tier resolution (per-route env → global env → default) covers the common cases:

- _"Route everything through Opus for a day"_ → set `CLAUDE_MODEL_DEFAULT=claude-opus-4-7`, redeploy, revert when done.
- _"Test the new Sonnet on coach only"_ → set `CLAUDE_MODEL_COACH=claude-sonnet-4-7`, observe via `LlmCall` + user feedback, keep or revert.
- _"Haiku is throttled — fallback coach to Sonnet 4.5 for now"_ → set `CLAUDE_MODEL_PASSAGE=claude-sonnet-4-5`, wait out the throttle, revert.

All overrides are optional strings in `src/lib/env.ts`. No validation against a known-models list — Anthropic adds models faster than we can update a list, and a typo fails fast on the next call with a clear API error.

**Alternatives considered.**

- _Hardcoded strings at call sites._ No central knob. Rejected.
- _Database-stored overrides (per-user, per-cohort)._ Useful for A/B tests; overkill for MVP. Can be added later as a thin wrapper around `getModel` that reads a flag before returning.
- _No overrides, rebuild-to-change._ Harmless in a small team; tedious once a model is misbehaving in production. The env-var pattern costs one line per call site to enable.

**Upgrade procedure.**

1. Set the route-specific env var to the new model in preview.
2. Exercise the route, compare output quality against a held-out eval (see `docs/ops/prompt-quality.md` once it exists).
3. Query `LlmCall` for cost and latency deltas.
4. Promote the env var to production. After a week of stable results, update `DEFAULTS` and remove the env var.

**Startup log.** At app boot, log the resolved `MODELS` mapping once to stdout and as a Sentry context (`{ claudeModels: MODELS }`). Anyone debugging "why is this call using Opus?" sees the answer in seconds.

**Revisit.** On every major Claude release, or whenever `LlmCall` shows a route's cost creeping.

**Dependents.** TASKS 0.10 (env schema), 4.2 (models.ts), 4.3 (`callClaude` uses `getModel`), every AI-touching task.

### Env vars for D15

Add to `src/lib/env.ts` server schema, all `z.string().optional()`:

```
CLAUDE_MODEL_DEFAULT
CLAUDE_MODEL_COACH
CLAUDE_MODEL_SESSION_PLAN
CLAUDE_MODEL_ONBOARDING_TURN
CLAUDE_MODEL_ONBOARDING_SYNTHESIS
CLAUDE_MODEL_NEW_IDENTITY_HABITS
CLAUDE_MODEL_ROUTINE_DESIGN
CLAUDE_MODEL_STACK_DESIGN
CLAUDE_MODEL_PROTOCOL_DESIGN
CLAUDE_MODEL_WEEKLY_ESSAY
CLAUDE_MODEL_PATTERN_SYNTHESIS
CLAUDE_MODEL_PASSAGE
```

None required. All blank in local dev → defaults apply.

---

## Secondary decisions (documented, not locked)

These don't rise to "expensive to reverse" but are worth recording:

- **Hosting.** Vercel. Matches Next.js, Inngest integration clean, preview deployments pair with Neon branches.
- **Auth.** NextAuth v5 (Auth.js) with email magic-link provider via Resend. No passkeys, no social login at launch. Passkeys considered for v0.2.
- **Email.** Resend. Free tier generous; API ergonomic; works for magic links and transactional.
- **Object storage.** Cloudflare R2. S3-API compatible (no lock-in), no egress fees, cheap.
- **Error tracking.** Sentry, enabled from Phase 1 (not deferred to P12). Client + server with source maps.
- **Analytics.** PostHog, enabled in P5+ when real flows exist.
- **Observability.** Structured JSON logs via `pino` from day one; Sentry breadcrumbs; Vercel runtime logs.
- **Rate limiting.** Upstash Redis + `@upstash/ratelimit`. Per-user per-route token buckets.
- **Env validation.** `@t3-oss/env-nextjs` with zod schemas. Fail-fast at boot.
- **CI.** GitHub Actions on every PR: `tsc`, `eslint`, `prettier --check`, `prisma validate`, `prisma migrate diff --exit-code`, `vitest run`. Block merge on red.
- **Testing.** Vitest for unit + integration; Playwright for two E2E flows (onboarding, habit toggle). Target ~70% coverage on helpers and API routes; 100% on privacy and invariants.
- **Branching.** Trunk-based. Commit directly to `main` locally; use branches for PRs that benefit from preview DBs or wider review. Tag phase milestones.
- **Commit messages.** Conventional commits: `feat:`, `fix:`, `chore:`, `port:`, `docs:`, `test:`. Phase boundaries tagged `phase-N-complete`.

---

## Quick reference — decision index

| ID  | Decision                                       | Locked | Primary dependents |
| --- | ---------------------------------------------- | ------ | ------------------ |
| D1  | RSC for reads, client for mutations            | ✓      | Every page         |
| D2  | Neon Postgres + branching                      | ✓      | Phase 0, 1         |
| D3  | Inngest for jobs                               | ✓      | Phase 6, 8, 11     |
| D4  | Neon transaction-mode pooler                   | ✓      | Phase 0            |
| D5  | Tailwind v4, rename borderLight→ruleLight      | ✓      | Phase 0, 2         |
| D6  | Monday-start ISO weeks                         | ✓      | Phase 3, 10        |
| D7  | Coach conversations persisted 90d              | ✓      | Phase 1, 6         |
| D8  | Tool use for all JSON calls                    | ✓      | Phase 4, 5, 6, 9   |
| D9  | Stream prose, non-stream tool use              | ✓      | Phase 4, 6         |
| D10 | Prompt caching on stable prefixes              | ✓      | Phase 4, 6         |
| D11 | Bloodwork/Protocol/Stack as lists              | ✓      | Phase 1, 9         |
| D12 | Explicit HabitIdentity M2M                     | ✓      | Phase 1            |
| D13 | UTC + user.timezone + dateKey helper           | ✓      | Phase 1, 3, 8      |
| D14 | ISO timestamps + dateKey strings in responses  | ✓      | All API routes     |
| D15 | Models: Sonnet default, Opus rare, Haiku cheap | ✓      | Phase 4, 5, 6      |

---

## Revision log

_(No revisions yet. Entries appear here when a decision changes.)_
