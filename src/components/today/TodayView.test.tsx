// @vitest-environment jsdom
/*
 * TodayView orchestrates the page: it filters habits via `shouldShowOnDate`,
 * groups by primary identity, sorts within each group by scheduled time,
 * and mounts the FrictionModal when HabitRow's onSkip fires. Render tests
 * exercise each of those branches against representative fixtures.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { TodayView } from "./TodayView";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { HabitDto, LogDto, TodayData } from "@/lib/schemas/api-today";

// TodayView calls useRouter + useSearchParams for the ?openHabit=<id>
// round-trip from Focus. Jsdom has no app-router provider; fake both
// with a minimal surface that satisfies the calls. Tests that care
// about the round-trip override mockSearchParams before rendering.
const mockRouter = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() };
const mockSearchParams = new URLSearchParams("");
vi.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => mockSearchParams,
}));

function buildClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function wrap(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const baseHabit = (overrides: Partial<HabitDto> & Pick<HabitDto, "id" | "name">): HabitDto => ({
  type: "boolean",
  unit: null,
  target: null,
  frequency: { type: "daily" },
  scheduledTime: null,
  scheduledTimeByDay: null,
  durationMinutes: null,
  pausedAt: null,
  identities: [{ id: "id_a", name: "The student", isPrimary: true }],
  why: "",
  howToStart: "",
  keepGoing: "",
  sessionPlan: null,
  ...overrides,
});

// Friday 2026-04-17 12:00 UTC — stable todayKey in fixture envelopes. Only
// tests whose assertions depend on the weekday of `new Date()` need to pin
// the clock (the weekend-filter test below does). The other tests craft
// fixtures that don't read `now` — pinning file-wide would collide with
// userEvent, which relies on real setTimeout for pointer simulation.
const todayKey = "2026-04-17";

afterEach(() => {
  // Defensive: any test that opts into fake timers must leave the suite
  // with real ones restored. Cheap to run unconditionally.
  vi.useRealTimers();
});

const envelope = (habits: HabitDto[], logs: LogDto[] = [], tz = "UTC"): ApiEnvelope<TodayData> => ({
  generatedAt: "2026-04-17T12:00:00.000Z",
  todayKey,
  weekKey: "2026-04-13",
  timezone: tz,
  data: { habits, logs },
});

function renderView(initialData: ApiEnvelope<TodayData>) {
  const client = buildClient();
  return {
    client,
    ...render(<TodayView initialData={initialData} />, {
      wrapper: wrap(client),
    }),
  };
}

describe("TodayView — identity grouping + sorting", () => {
  it("renders one section per identity that has at least one visible habit", () => {
    const initial = envelope([
      baseHabit({
        id: "h1",
        name: "Morning walk",
        identities: [{ id: "id_mover", name: "The person who moves", isPrimary: true }],
      }),
      baseHabit({
        id: "h2",
        name: "Read",
        identities: [{ id: "id_student", name: "The student", isPrimary: true }],
      }),
    ]);
    renderView(initial);

    expect(screen.getByRole("heading", { name: "The person who moves" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The student" })).toBeInTheDocument();
  });

  it("places habits within their primary identity (not secondary)", () => {
    const initial = envelope([
      baseHabit({
        id: "h1",
        name: "Cross-training",
        identities: [
          { id: "id_mover", name: "The person who moves", isPrimary: true },
          { id: "id_student", name: "The student", isPrimary: false },
        ],
      }),
    ]);
    renderView(initial);

    const moverSection = screen
      .getByRole("heading", { name: "The person who moves" })
      .closest("section")!;
    expect(within(moverSection).getByText("Cross-training")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "The student" })).not.toBeInTheDocument();
  });

  it("sorts habits within an identity by scheduled time (untimed last)", () => {
    const initial = envelope([
      baseHabit({ id: "h1", name: "Late one", scheduledTime: "21:00" }),
      baseHabit({ id: "h2", name: "Untimed" }),
      baseHabit({ id: "h3", name: "Early one", scheduledTime: "07:00" }),
    ]);
    renderView(initial);

    const names = screen.getAllByText(/Early one|Late one|Untimed/).map((el) => el.textContent);
    expect(names).toEqual(["Early one", "Late one", "Untimed"]);
  });
});

describe("TodayView — visibility filtering", () => {
  it("hides paused habits", () => {
    const initial = envelope([
      baseHabit({
        id: "h1",
        name: "Paused thing",
        pausedAt: "2026-04-01T00:00:00.000Z",
      }),
      baseHabit({ id: "h2", name: "Active thing" }),
    ]);
    renderView(initial);

    expect(screen.queryByText("Paused thing")).not.toBeInTheDocument();
    expect(screen.getByText("Active thing")).toBeInTheDocument();
  });

  it("hides a weekdays habit on a weekend (UTC todayKey 2026-04-19 is Sunday)", () => {
    // Override the Friday clock set in the file-level beforeEach — this
    // specific test needs the system clock AND the envelope aligned on
    // a Sunday for the weekday filter to return false.
    vi.setSystemTime(new Date("2026-04-19T12:00:00.000Z"));
    const sundayInitial: ApiEnvelope<TodayData> = {
      ...envelope([
        baseHabit({
          id: "h1",
          name: "Weekday-only",
          frequency: { type: "weekdays" },
        }),
      ]),
      generatedAt: "2026-04-19T12:00:00.000Z",
      todayKey: "2026-04-19",
      weekKey: "2026-04-13",
    };
    renderView(sundayInitial);

    expect(screen.queryByText("Weekday-only")).not.toBeInTheDocument();
  });
});

describe("TodayView — empty state", () => {
  it("shows the 'Nothing scheduled' note when habits exist but none qualify today", () => {
    const initial = envelope([
      baseHabit({
        id: "h1",
        name: "Paused habit",
        pausedAt: "2026-04-01T00:00:00.000Z",
      }),
    ]);
    renderView(initial);
    expect(screen.getByText(/nothing scheduled/i)).toBeInTheDocument();
    expect(screen.getByText(/rest is part of the practice/i)).toBeInTheDocument();
  });
});

describe("TodayView — skip flow mounts FrictionModal", () => {
  it("clicking Skip on a row opens FrictionModal; selecting a reason closes it", async () => {
    const initial = envelope([baseHabit({ id: "h1", name: "Morning walk" })]);
    renderView(initial);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^skip$/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Stub the network call the modal triggers; we don't care about settle here.
    let resolveFetch: (r: Response) => void;
    Object.defineProperty(globalThis, "fetch", {
      value: () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
      configurable: true,
      writable: true,
    });

    await userEvent.click(screen.getByRole("button", { name: "Forgot" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    resolveFetch!(
      new Response(
        JSON.stringify({
          generatedAt: "2026-04-17T12:00:01.000Z",
          todayKey,
          weekKey: "2026-04-13",
          timezone: "UTC",
          data: { log: null },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
  });
});

describe("TodayView — session + info modal wire-up", () => {
  it("clicking the habit name opens HabitSessionModal", async () => {
    // Mint a fresh Response per fetch call. A single shared instance
    // would have its body locked by the first consumer (useToday's
    // background refetch — initialData's generatedAt is older than the
    // 30s staleTime, so the refetch fires) and the second consumer
    // (useSessionPlan's auto-generate getReader call) would throw
    // ERR_INVALID_STATE. Production fetch always returns a fresh
    // Response per call; the stub now matches that contract.
    const makeSseResponse = () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("event: done\ndata: ok\n\n"));
            controller.close();
          },
        }),
        { status: 200, headers: { "content-type": "text/event-stream" } },
      );
    Object.defineProperty(globalThis, "fetch", {
      value: () => Promise.resolve(makeSseResponse()),
      configurable: true,
      writable: true,
    });

    const initial = envelope([baseHabit({ id: "h1", name: "Morning walk" })]);
    renderView(initial);

    await userEvent.click(screen.getByRole("button", { name: /open session for morning walk/i }));
    // The session modal renders a "Session" mono-label header that the
    // FrictionModal doesn't.
    expect(await screen.findByText("Session")).toBeInTheDocument();
  });

  it("clicking the How affordance opens HabitInfoModal", async () => {
    const initial = envelope([baseHabit({ id: "h1", name: "Morning walk", why: "Sun on skin." })]);
    renderView(initial);

    await userEvent.click(screen.getByRole("button", { name: /^how$/i }));
    expect(screen.getByText("About")).toBeInTheDocument();
    expect(screen.getByText("Sun on skin.")).toBeInTheDocument();
  });
});
