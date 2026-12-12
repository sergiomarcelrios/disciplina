# RSC Posture — Server vs Client Components

Per **D1**: RSC for reads, client components for mutations. This doc is the operating manual for that split. Read before writing any new page or component.

---

## Default posture

**Every file is a Server Component unless it declares `"use client"`.** That's the Next.js App Router default, and we lean into it.

- `src/app/**/page.tsx`, `src/app/**/layout.tsx` — Server Components. Fetch data via Prisma + `auth()`. Render initial HTML. Pass data as props to client islands.
- `src/app/api/**/route.ts` — Server handlers. Run in Node runtime by default; Edge if explicitly declared.
- `src/app/**/opengraph-image.tsx`, `icon.tsx`, `apple-icon.tsx`, `manifest.ts` — Server-generated metadata routes (some edge, some static).
- `src/components/**/*.tsx` — Server by default. Move to `"use client"` only when the component needs interactivity.

---

## When to go `"use client"`

A component **must** be a client component (add `"use client"` at the top) if it does any of:

- **Hooks.** `useState`, `useEffect`, `useRef`, `useReducer`, `useCallback`, `useMemo`, `useContext`, custom hooks, TanStack Query hooks.
- **Event handlers on DOM elements.** `onClick`, `onChange`, `onSubmit`, etc. (These serialize-to-client-render, so any component carrying them needs to be client.)
- **Browser APIs.** `window`, `document`, `navigator`, `Notification`, `localStorage`, `IndexedDB`, `SpeechRecognition`, `FileReader`, canvas, `setTimeout`/`setInterval`, `fetch` (client-side), `pushManager`, service worker.
- **Third-party libraries that touch `window` at module-load time.** Check before importing; wrap with `dynamic()` + `ssr: false` if needed.

---

## `<ClientOnly>` — defer render until hydration

Some components must never render server-side at all — usually because they measure the DOM or hold browser-only state. For those, wrap in `<ClientOnly>` (a thin wrapper that returns `null` on first render, then renders children after hydration). Primary users:

- `FocusRunner`, `RoutineRunner`, `OnboardingFlow` — full-page runners with timers and refs.
- `VoiceInput` — Web Speech API.
- Any component calling `new Image()`, canvas APIs, or `document.createElement` at mount.
- Any breathing-circle or sparkline that measures DOM on mount.

`<ClientOnly>` lives at `src/components/ClientOnly.tsx` once Phase 2 ships.

---

## Banned patterns

### In Server Components

- `useState`, any hook — will error at build.
- `onClick` and other event handlers — will error at build.
- `window.*`, `document.*`, `navigator.*` — will error at build or crash at SSR.
- `new Date()` used for UI display that needs to match client — causes hydration mismatch. Use `toLocaleString` with explicit `timeZone` instead.
- `Math.random()`, `crypto.randomUUID()` for anything that renders — non-deterministic output causes hydration mismatch. Move to client or use a stable deterministic seed.

### In Client Components

- `import { db }` or any Prisma client import. Data fetching is server-only. Client fetches via Route Handlers.
- `import { env }` from `@/lib/env` when the env var is server-only. Client can only read `NEXT_PUBLIC_*` vars.
- `fs`, `path`, `node:*` modules. Node APIs don't exist in the browser.
- Large server-only libraries (e.g. `@anthropic-ai/sdk`, `@prisma/client`) — accidentally importing these into a client bundle blows up the bundle size. Import them only from server files.

---

## Data flow shapes

### Server-rendered page

```tsx
// src/app/(app)/today/page.tsx  (Server Component)
import { auth } from "@/auth";
import { getTodayForUser } from "@/lib/db/today";
import { TodayView } from "@/components/today/TodayView"; // client component

export default async function TodayPage() {
  const session = await auth();
  if (!session?.user) redirect("/signin");

  const data = await getTodayForUser(session.user.id);
  return <TodayView initialData={data} />;
}
```

### Client island with mutations

```tsx
// src/components/today/TodayView.tsx  (Client Component)
"use client";

import { useToday } from "@/hooks/useToday";
import { useToggleHabit } from "@/hooks/useToggleHabit";

export function TodayView({ initialData }: { initialData: TodayData }) {
  const { data } = useToday({ initialData });
  const toggle = useToggleHabit();
  // ... interactive UI ...
}
```

The server component fetches once, hydrates into TanStack Query's cache via `initialData`, and the client manages live updates.

---

## Route Handler posture

All mutation endpoints are Route Handlers under `src/app/api/*`:

- **Node runtime by default** (Prisma, Anthropic SDK, Inngest work here).
- **Edge runtime only when explicitly needed** — e.g. `instrumentation.ts` for middleware. Prisma does NOT work on Edge (per **D4**).
- **Auth check first.** Every handler starts with `const session = await auth(); if (!session?.user) return 401;`.

---

## Exceptions + pragmatism

- **Interactive demos.** Sometimes a page is entirely interactive (no server data). Make the page a Server Component that renders a client component anyway — this keeps the layout server-rendered and the page-level `metadata` export usable.
- **Parallel data fetches.** In Server Components, use `Promise.all` to parallelize multiple queries. Don't serialize them unless you have to.
- **Streaming with Suspense.** Wrap slow data fetches in `<Suspense>` with a fallback so the shell renders immediately. Phase 4+ uses this for AI responses.

---

## Enforcement

- **Parallel track P.9** (in `docs/PORT_PLAN.md`): reviewer checks that no `"use client"` component imports server-only code.
- **ESLint rules** (to add as needed): we may add `no-restricted-imports` to block `@prisma/client` in client components once the codebase grows.
- **Build time:** Next will error if you use a hook in a Server Component. That's the most reliable enforcement.

---

## Quick reference

| Task                                      | Posture                                          |
| ----------------------------------------- | ------------------------------------------------ |
| Render a page with DB data                | Server Component                                 |
| Render a page with user-interactive state | Server shell + client island                     |
| Toggle a habit                            | Client component calling Route Handler           |
| Display a photo                           | Server Component with signed URL                 |
| Upload a photo                            | Client component (uses FileReader / canvas)      |
| Modal / dropdown / menu                   | Client component                                 |
| Map over data with a loop                 | Either — prefer server                           |
| Read `process.env.ANTHROPIC_API_KEY`      | Server only                                      |
| Read `process.env.NEXT_PUBLIC_SENTRY_DSN` | Either                                           |
| Call `Notification.requestPermission()`   | Client, wrapped in `<ClientOnly>` if render-time |
| Schedule a reminder                       | Server (via Inngest)                             |
| Tick a countdown                          | Client                                           |
