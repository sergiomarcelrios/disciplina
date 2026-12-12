# API + Mutation Conventions

Shape, serialization, error handling, and client integration patterns for the Disciplina API surface. Applies to every route under `src/app/api/*`.

Read alongside `docs/design/decisions.md` (**D1** RSC, **D8** tool use, **D9** streaming, **D13** timezones, **D14** date serialization).

---

## Route shape

One route handler per endpoint, at `src/app/api/<resource>/route.ts` or `src/app/api/<resource>/[id]/route.ts`. Handlers export typed HTTP methods.

```ts
// src/app/api/habits/[id]/toggle/route.ts

import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { rateLimit } from "@/lib/rate-limit";
import { toggleHabitLog } from "@/lib/db/logs";
import { toggleHabitSchema } from "@/lib/schemas/habits";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const allowed = await rateLimit(session.user.id, "habit:toggle");
  if (!allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const body = await req.json().catch(() => ({}));
  const input = toggleHabitSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  const result = await toggleHabitLog(session.user.id, params.id, input.data);
  return NextResponse.json(result);
}
```

Every handler:

1. CSRF: `isSameOrigin(req)` for state-mutating routes → 403 on mismatch.
2. Auth check: `requireAuthContext()` → 401 JSON on no session.
3. Rate limit (Task 3.6 — deferred to Phase 4's mutation-surface sweep; the example above is aspirational until then).
4. Zod validate the body.
5. Business logic via `src/lib/db/*` or `src/lib/log-actions.ts`.
6. Response via `NextResponse.json(buildEnvelope(ctx, ...))`.

---

## Response shape

### Success

```json
{ "data": { ... } }
```

For collections:

```json
{ "data": [ ... ], "cursor": "..." }
```

### Error

```json
{ "error": "<code>", "details"?: { ... } }
```

Error codes are a closed set:

- `unauthorized` — 401, no session.
- `forbidden` — 403, session exists but not allowed.
- `not_found` — 404.
- `validation` — 400, Zod failure; `details` contains flattened field errors.
- `rate_limited` — 429.
- `conflict` — 409, e.g. unique constraint violation.
- `internal` — 500, unexpected. Logged to Sentry.

Never leak stack traces or raw Prisma errors to the client.

> **Naming note (transitional):** Phase 1's `/api/export` uses `"unauthorized"` as its 401 code. Phase 2+ routes use `"unauthenticated"` (semantically correct — 401 means "not authenticated"; 403 is "not authorized"). Don't rush to break the Phase 1 route; both will coexist until the next sweep touches it.

---

## Shell envelope helpers (Phase 2+)

Every tab fetch and resource GET wraps its payload in the same envelope, per **D14**:

```ts
// src/lib/api/envelope.ts — client-safe type
export type ApiEnvelope<TData> = {
  generatedAt: string; // ISO 8601 UTC
  todayKey: string; // "YYYY-MM-DD" in the user's timezone
  weekKey: string; // "YYYY-MM-DD" — Monday of the current week (D6)
  timezone: string; // IANA tz string (added Phase 3 so client helpers don't invent their own source)
  data: TData;
};
```

Two helpers live in `src/lib/api/server.ts` (marked `"server-only"` so an accidental client import fails at build):

```ts
// requireAuthContext — session check + user timezone lookup in one call.
// Returns null when unauthenticated; the caller returns 401 JSON.
const ctx = await requireAuthContext();
if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

// buildEnvelope — wraps a data payload in the D14 envelope using the
// user's timezone to derive todayKey / weekKey server-side.
return NextResponse.json(buildEnvelope(ctx, { habits: [...] }));
```

**Why a shared envelope:** the `generatedAt`/`todayKey`/`weekKey` fields are needed on _every_ tab surface for "as of" captions, consistency stripes, and cache invalidation. Computing them in every handler would invite drift (wrong format, wrong timezone, wrong week anchor). Put them in the envelope; clients read them.

Phase 2 stubs return the envelope with `data: {}`. Each consuming phase extends the `data` shape against a real renderer:

- Phase 3 fills `/api/today` with `{ habits, logs }`. `dueNow`, `routineBegin`, `activeProtocol`, `witness`, `sundayPrompt` were originally planned for Phase 3 (Tasks 3.10–3.11) but are deferred to their consuming phases (session modal in Phase 4; active-protocol + witness consumers in later phases). Rendering empty slots now would be speculative per `docs/design/port-conventions.md`.
- Phase 5 fills `/api/becoming` (identities with their habits + consistency).
- Phase 6 fills `/api/reflection`.
- Phase 7 fills `/api/focus`.
- Phase 9 fills `/api/practice`.
- Phase 10 fills `/api/this-week`.

### Middleware posture

Middleware (`src/auth.config.ts` `authorized` callback) lets `/api/*` paths through unconditionally — each route handler self-gates via `requireAuthContext()`. This is deliberate: API callers get proper 401 JSON rather than a 307 redirect to `/signin`. Page routes still go through the middleware redirect.

---

## Date serialization (per D14)

All date/time fields follow this pattern in JSON responses:

- **Timestamps** — ISO 8601 UTC, e.g. `"2026-04-17T22:30:15.123Z"`.
- **Day-keyed fields** (`date`, `dateKey`, `weekKey`) — `"YYYY-MM-DD"` strings, already user-timezone-normalized server-side.

Example habit log:

```json
{
  "id": "log_abc",
  "habitId": "hab_xyz",
  "dateKey": "2026-04-17",
  "ts": "2026-04-17T22:30:15.123Z",
  "completed": true
}
```

Clients never compute `dateKey` from a timestamp. If you need the day of a timestamp on the client, the server already sent it.

---

## Streaming responses (per D9)

For streaming Claude calls, Route Handlers return a `Response` with a `ReadableStream`:

```ts
export async function POST(req: Request) {
  // ... auth + validate + setup ...
  const stream = await callClaudeMessages({ model, systemPrompt, messages, stream: true });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
```

Client consumption uses Vercel AI SDK's `useChat`/`useCompletion` or a thin custom hook that reads the stream via `response.body.getReader()`.

---

## Mutations + optimistic updates (P.6)

Every mutation that updates data the user is currently looking at uses optimistic updates.

```ts
// src/hooks/useToggleHabit.ts

import { useMutation, useQueryClient } from "@tanstack/react-query";

export function useToggleHabit() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ habitId }: { habitId: string }) => {
      const res = await fetch(`/api/habits/${habitId}/toggle`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onMutate: async ({ habitId }) => {
      await qc.cancelQueries({ queryKey: ["today"] });
      const prev = qc.getQueryData(["today"]);
      qc.setQueryData(["today"], (data: any) => {
        // flip the completion state of habitId
        return { ...data, logs: { ...data.logs /* computed */ } };
      });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(["today"], ctx.prev);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["today"] });
    },
  });
}
```

The list of mutations requiring this pattern lives in `PORT_PLAN.md` §P.6.

---

## Error handling in mutations

UI surfaces errors non-intrusively:

- Temporary network failures: small inline "try again" banner above the affected area, auto-retries once after 2 seconds.
- Validation errors: inline field error text, editorial voice ("a reason is needed" not "Error: frictionReason is required").
- Rate-limit errors: the literary voice suggests "one moment — we're moving a little fast" and a ~15 second cool-down.
- Server errors: "Something slipped. Try again in a moment." with a "report this" link that captures context to Sentry.

Never surface stack traces. Never surface field names verbatim.

---

## Loading states

Every data-fetching surface has three states:

1. **Loading** — skeleton matching the final layout. Never a spinner. Use placeholder text in mono-label style ("Gathering…" works if the serif layout needs it).
2. **Empty** — explicit message matching the prototype's voice (e.g. "Nothing scheduled today. Rest is also practice." rather than "No results").
3. **Error** — same register as above.

Loading state example for Today:

```tsx
function TodayLoading() {
  return (
    <div className="serif text-text-faint italic" aria-busy="true">
      gathering today…
    </div>
  );
}
```

---

## Pagination

When a collection grows large (coach conversations, weekly essays over years, photos):

- Use cursor-based pagination, not offset-based.
- Cursor is the last row's `createdAt` timestamp ISO string.
- Default page size: 20.
- Response includes `cursor` if more pages exist; omitted if last page.
- Client: TanStack Query's `useInfiniteQuery`.

---

## CSRF

Next.js server actions have built-in CSRF protection. For plain Route Handlers:

- All state-modifying routes require an authenticated session.
- NextAuth sets `SameSite=Lax` session cookies, which mitigates CSRF for top-level navigations.
- POST/PATCH/DELETE handlers verify the `Origin` header matches the current app origin. A helper in `src/lib/csrf.ts` does this; all mutation handlers call it.

---

## Idempotency

Mutations that a user might repeat (toggle, save review) are idempotent by design: toggling an already-completed habit toggles it back; saving a review upserts on `(userId, dateKey)`. No need for explicit idempotency keys.

Mutations that create new unique rows (create habit, upload photo) accept an optional `Idempotency-Key` header and short-circuit if the key was seen recently. Prevents double-creates on mobile network flapping.

---

## Type sharing

API input/output types are defined once in `src/lib/schemas/*.ts` via zod, `z.infer`'d for TypeScript. Both the server (route handlers) and client (fetch hooks) import these.

```ts
// src/lib/schemas/habits.ts
export const habitSchema = z.object({
  /* ... */
});
export type Habit = z.infer<typeof habitSchema>;
```

---

## Observability (per Sentry + pino)

- Every route handler wraps the body in a try/catch that logs unexpected errors to Sentry and returns `{ error: 'internal' }`.
- `pino` logs are structured JSON with allowlisted keys: `userId`, `route`, `statusCode`, `durationMs`, `eventType`. No free-form content from user inputs.
- Sentry `beforeSend` redacts sensitive fields (review text, photos, etc. — see `docs/security/witness-threat-model.md` §2).

---

## Status

- **2026-04-18 (Phase 3 complete):** `/api/today` returns real data (`{ habits, logs }`). Three mutation routes ship under `/api/habits/[id]/{toggle,skip,quantity}` — each gated by `isSameOrigin` + `requireAuthContext`, each validated by a Zod schema, each wrapping responses in the envelope. Three matching hooks (`useToggleHabit`, `useSkipHabit`, `useSetQuantity`) use the shared `TODAY_QUERY_KEY` for optimistic-update + invalidation. Envelope gained a `timezone` field so client-side schedule helpers don't have to track timezone state. Middleware was refactored during Phase 3 to a cookie-presence-only check (the previous NextAuth middleware threw `JWEInvalid` on opaque DB session IDs); `/api/*` still self-gates per the posture above.
- **2026-04-18 (Phase 2 complete):** Envelope helpers (`ApiEnvelope<T>`, `requireAuthContext`, `buildEnvelope`) live in `src/lib/api/`. Six tab stubs (`/api/today` … `/api/reflection`) ship with the envelope shape (empty `data`). Six query hooks in `src/hooks/use*.ts`.
- **Drafted pre-Phase 2:** Route shape, error codes, streaming, optimistic-update skeleton, observability conventions. Unchanged.
