# Witness — Threat Model

The witness is the app's only social feature. Privacy leakage here is the single highest-impact failure mode. This document enumerates every surface where leakage is possible and the control at that surface.

This doc is drafted pre-Phase 11e with placeholders for surfaces that don't exist yet. It is completed and signed off as part of TASKS 11e.3–11e.4.

**Current status (as of phase 11e.3 partial landing):**

- Real-user view projector lives at `src/lib/witness/view-projector.ts` — pure, no I/O, returns the EXACT four allow-listed fields.
- DB-layer query at `src/lib/db/witness.ts:getConnectedUserView` reads only `Identity.name`, a narrow projection of `Habit` (id/type/target/frequency/pausedAt — no name, why, howToStart, keepGoing), a narrow projection of `HabitLog` (habitId/dateKey/completed/quantity — explicitly NOT frictionReason), and presence-only rows for `DailyReview` / `WeeklyReview`. Every `select` clause IS the privacy boundary — adding a field is a deliberate diff.
- Preset-branch privacy tests at `src/lib/db/witness.test.ts`; real-user-branch projector tests at `src/lib/witness/view-projector.test.ts` — 12 tests total pinning the four-field allow-list + forbidden-substring scan.
- **Still pending:** 11e.1 invite/accept schema + flow, 11e.2 SSE nudge transport, integration test suite that spins up two real users and asserts no leakage across the full observability stack.

---

## What the witness sees

Exactly four fields about the connected user (User A viewing witness B's data, or B viewing A's):

1. `identityNames: string[]` — the partner's identity names, nothing else about them.
2. `consistency7d: number` — 7-day active-habit consistency percentage.
3. `reviewedToday: boolean` — whether today's daily review has any content.
4. `lastWeeklyReviewExists: boolean` — whether the most recent weekKey has a review row.

That's it. Those four. Anything beyond is a leak.

## What the witness must never see

- Review text (daily or weekly).
- Coach conversation content.
- Photos, photo notes.
- Vitals, health provider details, daily metrics.
- Supplement stack details.
- Bloodwork values.
- Protocol details (title, phases, content).
- Individual habit names, identities-to-habits map, habit why/howToStart/keepGoing.
- Per-habit completion history.
- Friction reasons.
- Focus session details.

---

## Leakage surfaces and controls

### 1. API response body

**Surface.** `GET /api/witness/view` and any related endpoints.

**Control.**

- Response Zod schema has exactly the four safe fields. Client-side `z.object(...).strict()` in `useWitnessView` rejects extras.
- Server-side query at `src/lib/db/witness.ts:getConnectedUserView` runs narrow `select` clauses enumerating exactly which partner fields we read — no `SELECT *`, no include of habit content, no read of friction reasons or review text. The route handler at `src/app/api/witness/view/route.ts` then passes the projected view through `filterToViewFields` as a second pass that clips to `WITNESS_VIEW_FIELDS`.
- Route response has a single allow-list: `WITNESS_VIEW_FIELDS` in `src/lib/constants/witness.ts`. Adding a field there is a diff reviewers will notice.
- **Shipped tests.** Preset-path allow-list + forbidden-substring scan at `src/lib/db/witness.test.ts`; real-user projector allow-list + clamp + forbidden-substring scan at `src/lib/witness/view-projector.test.ts`.
- **Pending test (11e.3).** End-to-end integration: seed two users with full state, connect as witnesses, call `/api/witness/view` over HTTP, assert body matches schema + contains no substring from forbidden fields of the partner's full state.

### 2. Observability — Sentry

**Surface.** Sentry events include request URL, stack traces with local variables, breadcrumbs of recent actions.

**Control.**

- Sentry `beforeSend` hook strips known-sensitive fields from event `extra`, `contexts`, and `tags`. Allowlist: `userId`, `route`, `statusCode`. Redact: anything in the "must never see" list above.
- Integration test: trigger an error in the witness view path with full user state; inspect the event payload sent to Sentry; assert no forbidden substring.
- Breadcrumbs: explicit `Sentry.addBreadcrumb` uses only safe keys.

### 3. Application logs

**Surface.** `pino` structured logs.

**Control.**

- Log helper only accepts allowlisted structured keys: `userId`, `witnessId`, `route`, `statusCode`, `durationMs`, `eventType`. No free-form `message` interpolation from user content.
- Code review checklist includes "no log line includes user content in witness code paths."
- Integration test greps stdout during a test run; asserts no forbidden substring.

### 4. Analytics — PostHog

**Surface.** PostHog events carry event name + optional properties.

**Control.**

- Witness-related events (`witness_connected`, `witness_view_opened`, `witness_nudge_sent`, `witness_nudge_received`) carry only `userId` (hashed) and timestamp. **No payload.**
- Nudge text is never sent to PostHog.

### 5. Error messages

**Surface.** User-facing error strings.

**Control.**

- Generic error messages in witness code paths: "Couldn't load right now." No stack traces, no field names, no IDs exposed.

### 6. Real-time channel names (SSE, Phase 11e)

**Surface.** SSE channel naming per-user.

**Control.**

- Channel name uses opaque session-scoped id (stored server-side, not the user ID or email).
- `GET /api/witness/events?channelId=...` validates the channelId against the session; rejects on mismatch.

### 7. Timing-based inference

**Surface.** Response time differences can reveal state. E.g., a longer response when a review exists vs not.

**Control.**

- Response time for `/api/witness/view` is padded to a minimum of 50ms regardless of underlying query time. Tested with artificially fast and slow query paths.

### 8. Nudge content

**Surface.** `POST /api/witness/nudge` and delivery via SSE.

**Control.**

- Nudge content is a free-form string **authored by the sending user**. It's shown only to the recipient. It's legitimately theirs to send.
- But: nudge content must never leak via Sentry breadcrumbs, logs, PostHog, or fields other than the Nudge table and the SSE delivery to the recipient.
- Server-side length cap: 1000 characters. No other processing.

### 9. Cross-user data access patterns

**Surface.** Prisma queries that join User A's data with User B's rows.

**Control.**

- The only place witness-view fields are computed from partner data is in a single server helper `src/lib/witness/view.ts` that runs a parameterized query against the dedicated Postgres view.
- All other witness-related Prisma queries operate on User A's own `Witness` row (which includes the `connectedUserId` FK but never joins through to B's private data).

### 10. Invite/accept flow

**Surface.** Invite tokens, acceptance URLs.

**Control.**

- Tokens are single-use, time-limited (24h), generated via `crypto.randomBytes(32)`.
- Accepting records `AuditEvent` with `{ kind: 'witness_connect', userId, partnerId }`.
- Revoking (either side can `DELETE`) immediately severs both rows' `connectedUserId` and emits SSE disconnect events.

---

## Tests

The privacy test suite lives at `tests/privacy/witness.test.ts`. It:

1. Seeds two users with **full state** (reviews, photos, vitals, stack, bloodwork, protocol, coach messages, focus sessions).
2. Connects them as witnesses.
3. For each observability surface (API response, Sentry event, log output, PostHog event, SSE payload):
   - Exercises the surface.
   - Asserts no forbidden substring appears.
4. Runs as a required CI check.

Adding a new field to any of the partner user's tables requires the developer to either:

- Explicitly mark the field as witness-safe and add it to the view + Zod schema.
- Or add an `@exclude('witness')` annotation (lint-enforced) confirming it's not exposed.

---

## Review checklist (for PRs touching witness code paths)

- [ ] No new field added to the witness view schema without explicit review.
- [ ] No new log line includes user-content strings.
- [ ] No new Sentry breadcrumb includes user-content strings.
- [ ] No new PostHog event carries a user-content payload.
- [ ] Privacy test suite passes.
- [ ] Timing-padding preserved.

---

## Signoff

This threat model is signed off as complete when:

- All 10 surfaces have a control + passing test.
- Review checklist added to CONTRIBUTING.md or PR template.
- A privacy-surface audit has been run on a production-like dataset with no leaks found.

**Status:** Partial — phase 11e.3 shipped the real-user view projector + its privacy test suite. The doc remains open for 11e.1 (invite/accept), 11e.2 (SSE transport), and the end-to-end integration test. See "Still pending" in the header for the explicit list.
