// @vitest-environment jsdom
/*
 * Focused tests for HabitSessionModal. Mocks fetch so the streaming
 * + toggle paths land safely; verifies render contracts (header, why,
 * cached plan, auto-generate gate), timer interactions, and mark-
 * complete wiring.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { HabitSessionModal } from "./HabitSessionModal";
import type { HabitDto } from "@/lib/schemas/api-today";

// Mock useRouter — the modal uses it for arrive-first navigation;
// testing-library's jsdom env has no app-router provider, so calls
// must not crash. Tests that care about navigation spy on this mock.
const routerMock = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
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

const HABIT: HabitDto = {
  id: "h1",
  name: "Lift weights",
  type: "boolean",
  unit: null,
  target: null,
  frequency: { type: "daily" },
  scheduledTime: "17:00",
  scheduledTimeByDay: null,
  durationMinutes: 45,
  pausedAt: null,
  identities: [{ id: "id_a", name: "The student", isPrimary: true }],
  why: "Keep the hardware through the decades.",
  howToStart: "",
  keepGoing: "",
  sessionPlan: null,
};

function sseStream(events: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const e of events) controller.enqueue(encoder.encode(e));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function jsonResponse(data: unknown) {
  return new Response(
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      todayKey: "2026-04-19",
      weekKey: "2026-04-13",
      timezone: "UTC",
      data,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HabitSessionModal — header + sections", () => {
  it("renders the habit name + scheduled time + duration in the header", () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);

    const client = buildClient();
    render(<HabitSessionModal habit={HABIT} onClose={() => {}} />, { wrapper: wrap(client) });

    expect(screen.getByRole("heading", { name: "Lift weights" })).toBeInTheDocument();
    expect(screen.getByText(/5:00 pm/i)).toBeInTheDocument();
    // Visual is uppercase via CSS `mono-label`; DOM text is lowercase from fmtDuration.
    expect(screen.getByText("45m")).toBeInTheDocument();
  });

  it("renders the 'Why you're here' blockquote when habit.why is set", () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);

    const client = buildClient();
    render(<HabitSessionModal habit={HABIT} onClose={() => {}} />, { wrapper: wrap(client) });

    expect(screen.getByText(/Why you/i)).toBeInTheDocument();
    expect(screen.getByText("Keep the hardware through the decades.")).toBeInTheDocument();
  });

  it("hides the 'Why you're here' section when habit.why is empty", () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);
    const noWhy = { ...HABIT, why: "" };

    const client = buildClient();
    render(<HabitSessionModal habit={noWhy} onClose={() => {}} />, { wrapper: wrap(client) });

    expect(screen.queryByText(/Why you/i)).not.toBeInTheDocument();
  });
});

describe("HabitSessionModal — auto-generate gate", () => {
  it("auto-fires POST /api/claude/session-plan on mount when sessionPlan is null", async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);

    const client = buildClient();
    render(<HabitSessionModal habit={HABIT} onClose={() => {}} />, { wrapper: wrap(client) });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/claude/session-plan");
  });

  it("does NOT auto-fire when habit.sessionPlan already has a cached plan", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const cached = { ...HABIT, sessionPlan: "Cached plan from a prior session." };

    const client = buildClient();
    render(<HabitSessionModal habit={cached} onClose={() => {}} />, { wrapper: wrap(client) });

    expect(screen.getByText("Cached plan from a prior session.")).toBeInTheDocument();
    // Wait one tick to be sure no fetch was queued.
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("HabitSessionModal — mark complete", () => {
  it("calls POST /api/habits/[id]/toggle and closes on Mark complete", async () => {
    // Cached plan → no auto-generate → only the toggle call fires.
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ log: null }));
    vi.stubGlobal("fetch", fetchMock);
    const onClose = vi.fn();

    const client = buildClient();
    const cached = { ...HABIT, sessionPlan: "Plan." };
    render(<HabitSessionModal habit={cached} onClose={onClose} />, { wrapper: wrap(client) });

    await userEvent.click(screen.getByRole("button", { name: "Mark complete" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const lastCall = fetchMock.mock.calls.at(-1)!;
    expect(lastCall[0]).toBe(`/api/habits/${HABIT.id}/toggle`);
    expect(lastCall[1]).toMatchObject({ method: "POST" });
  });
});

describe("HabitSessionModal — timer", () => {
  it("renders 'Start session' initially with the duration formatted as M:SS", () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);

    const client = buildClient();
    render(<HabitSessionModal habit={HABIT} onClose={() => {}} />, { wrapper: wrap(client) });

    // 45 minutes → 45:00.
    expect(screen.getByLabelText("Time remaining")).toHaveTextContent("45:00");
    expect(screen.getByRole("button", { name: "Start session" })).toBeInTheDocument();
  });

  it("swaps Start to Pause once started", async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);

    const client = buildClient();
    render(<HabitSessionModal habit={HABIT} onClose={() => {}} />, { wrapper: wrap(client) });

    await userEvent.click(screen.getByRole("button", { name: "Start session" }));
    expect(screen.queryByRole("button", { name: "Start session" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });
});

describe("HabitSessionModal — Arrive first routing", () => {
  it("routes to /focus/{id}/run with returnTo=habit:<id> on click", async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);
    routerMock.push.mockClear();

    const client = buildClient();
    render(<HabitSessionModal habit={HABIT} onClose={() => {}} />, { wrapper: wrap(client) });

    // "Pre-session settle" is the first HABIT_PREP_PRACTICE — prototype
    // order: pre_session_settle → physiological_sigh → box_breath.
    await userEvent.click(screen.getByRole("button", { name: /pre-session settle/i }));
    expect(routerMock.push).toHaveBeenCalledWith(
      "/focus/pre_session_settle/run?returnTo=habit%3Ah1",
    );
  });
});
