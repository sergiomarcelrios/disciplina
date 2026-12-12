# disciplina

**A contemplative practice journal: identities instead of streaks, habits that serve them, and an AI coach that has read everything you've written.**

![Disciplina](docs/screenshots/hero.png)

> Full source, MIT licensed. The screenshots use a seeded sample journal for a made-up person; no real
> entries. This is v0.1.0, the first complete version. A redesign is in progress separately.

## The problem

Habit trackers are built like games: streaks, badges, confetti, and a red X that makes you quit the day
after you miss. I wanted the opposite. Start from who you're trying to become, let habits be evidence for
that, review the week in your own words, and get feedback that reads like a thoughtful letter instead of a
push notification. It started as a 5,600-line single-file prototype and was ported phase by phase into a
production app.

## What it does

- **Becoming.** Identities ("The writer", "Someone who keeps their word") with the habits that serve each one
  and their 30-day consistency.
- **Today and This Week.** The day's practices grouped by identity, with schedules per weekday, quantity
  targets and a friction reason when something gets skipped. The week view shows what was kept.
- **Onboarding as a conversation.** Claude interviews you, then writes a short profile, a coaching tone and
  first identities and habits for you to edit.
- **Practice.** Morning and evening routines that auto-log the habits inside them, a focus library (breathing,
  body scan, NSDR) with guided runners, and optional protocol, supplement-stack and bloodwork sections.
- **Reflection.** A three-line daily review, a five-question weekly review, and a weekly essay Claude writes
  back from your own week. Across weeks it names themes, tensions and openings.
- **Coach.** A streaming chat that has your identities, habits, consistency and reviews in context, with
  saved conversations.
- **Witness.** One person who sees only four things: your identity names, 7-day consistency, whether you
  reviewed today, and whether a weekly review exists. Never your words, photos or health data.
- **Reminders and photos.** Web push at each habit's scheduled time (with quiet hours), and a photo journal
  with thumbnails generated in the background.

## How it works

```mermaid
flowchart TD
    UI[Next.js app<br/>server components + TanStack Query] --> API[Route handlers<br/>zod at every boundary]
    API --> DB[(Postgres via Prisma)]
    API --> CL[Claude<br/>coach · essays · patterns · onboarding · routines]
    CL -->|streamed| UI
    API --> JOBS[Background jobs<br/>reminders · thumbnails]
    JOBS --> PUSH[Web push]
    JOBS --> R2[Object storage<br/>photos]
    AUTH[Magic link + 8-digit code<br/>database sessions] --> API
```

**Prompts are code.** Every Claude call site has its own prompt module, model choice (overridable per route
by env var), token logging, and per-user daily limits. Long answers stream over server-sent events.

**Privacy is a projection, not a promise.** The witness endpoint builds its response from an allowlist of
four fields, and a test suite asserts nothing else can appear in it. The threat model is in
[`docs/security/witness-threat-model.md`](docs/security/witness-threat-model.md).

**Dates in the user's timezone.** Every day and week key is derived from the user's timezone, never from
the server clock, so a habit logged at 11:50 PM in New York lands on the right day.

**Port, then improve.** The prototype was kept as the reference while each phase moved one surface over,
with its tests, before the next began. Design decisions are logged in [`docs/design/`](docs/design/).

## Screenshots

|                                            |                                              |                                                    |
| ------------------------------------------ | -------------------------------------------- | -------------------------------------------------- |
| ![Today](docs/screenshots/today.png)       | ![This week](docs/screenshots/this-week.png) | ![Becoming](docs/screenshots/becoming.png)         |
| Today, grouped by identity                 | The week at a glance                         | Identities and 30-day consistency                  |
| ![Routines](docs/screenshots/routines.png) | ![Patterns](docs/screenshots/patterns.png)   | ![Weekly essay](docs/screenshots/weekly-essay.png) |
| Morning and evening routines               | Patterns across seven weeks of reviews       | A weekly review and the letter written back        |
| ![Witness](docs/screenshots/witness.png)   | ![Coach](docs/screenshots/coach.png)         |                                                    |
| The witness sees four fields, nothing more | The coach                                    |                                                    |

## Stack

| Layer            | Tools                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| App              | Next.js 16 (App Router), React 19, TypeScript strict, Tailwind v4, TanStack Query                      |
| Data             | Postgres, Prisma 7 with the pg driver adapter, zod schemas                                             |
| Auth             | NextAuth v5, magic link plus 8-digit code via Resend, database sessions                                |
| AI               | Anthropic SDK: streaming coach, onboarding, weekly essays, pattern synthesis, routine and stack design |
| Jobs and storage | Inngest (reminders, thumbnails), Cloudflare R2 (photos), Web Push with VAPID                           |
| Quality          | Vitest (680+ tests), ESLint, Prettier, gitleaks pre-commit hook, CI on every push                      |

## How to run

Requires Node 22+, pnpm 10 and Postgres 14+.

```bash
pnpm install                       # also generates the Prisma client
cp .env.example .env.local         # then fill in the values below
pnpm db:migrate                    # creates the schema in DATABASE_URL
pnpm seed                          # optional: a test user with 2 identities and 5 habits
pnpm dev                           # http://localhost:3000
```

In `.env.local`:

- **Required:** `DATABASE_URL`, `NEXTAUTH_SECRET` (`openssl rand -base64 32`), `RESEND_API_KEY` and
  `EMAIL_FROM` (sign-in codes are emailed), `ANTHROPIC_API_KEY`.
- **Placeholders are fine locally:** R2, Inngest and VAPID only need non-empty values to boot. Photos,
  background jobs and push stay off until they're real.
- To sign in as the seeded user, run `SEED_EMAIL=you@yourdomain.com pnpm seed` with an address your Resend
  account can deliver to.

Checks: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`.

## What I learned

- **A prototype is a spec.** Keeping the single-file version as the reference made the port a series of
  small, checkable moves instead of a rewrite from memory.
- **Tone is a feature.** The same data reads very differently as a streak counter or as a letter. Most of
  the work on the AI side was in the prompts' voice, not the plumbing.
- **Enforce privacy in the shape of the data.** Deciding exactly which four fields a witness can ever see,
  and testing for it, was simpler and safer than filtering later.

## License

MIT. See [LICENSE](LICENSE).
