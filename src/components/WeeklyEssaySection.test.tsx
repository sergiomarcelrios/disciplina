// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { WeeklyEssaySection, type WeeklyEssayRow } from "./WeeklyEssaySection";

function sseResponse(events: string[]): Response {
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

const ESSAY_FIXTURE: WeeklyEssayRow = {
  weekKey: "2026-04-13",
  version: 1,
  text: "A quiet week that nonetheless moved the arrow forward.",
  createdAt: "2026-04-19T22:00:00.000Z",
};

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WeeklyEssaySection — empty state", () => {
  it("shows the prologue copy and Ask Claude CTA when no prior essay exists", () => {
    render(
      <WeeklyEssaySection weekKey="2026-04-13" weekLabel="Week of April 13" existing={null} />,
      { wrapper: wrap(buildClient()) },
    );
    expect(screen.getByRole("button", { name: /ask claude/i })).toBeEnabled();
    expect(
      screen.getByText(/Claude reads your habits, your consistency, your reviews/i),
    ).toBeInTheDocument();
  });
});

describe("WeeklyEssaySection — cached state", () => {
  it("renders the persisted essay + version label, and swaps the CTA to 'Write a new one'", () => {
    render(
      <WeeklyEssaySection
        weekKey="2026-04-13"
        weekLabel="Week of April 13"
        existing={ESSAY_FIXTURE}
      />,
      { wrapper: wrap(buildClient()) },
    );
    expect(screen.getByText(ESSAY_FIXTURE.text)).toBeInTheDocument();
    expect(screen.getByText(/Claude · version 1/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /write a new one/i })).toBeEnabled();
  });
});

describe("WeeklyEssaySection — streaming", () => {
  it("streams chunks into the live prose and invalidates reflection on `done`", async () => {
    const events = [
      "data: It was a week shaped\n\n",
      "data:  by the reading habit.\n\n",
      "event: done\ndata: ok\n\n",
    ];
    const fetchMock = vi.fn().mockResolvedValue(sseResponse(events));
    vi.stubGlobal("fetch", fetchMock);

    const client = buildClient();
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");

    const user = userEvent.setup();
    render(
      <WeeklyEssaySection weekKey="2026-04-13" weekLabel="Week of April 13" existing={null} />,
      { wrapper: wrap(client) },
    );

    await user.click(screen.getByRole("button", { name: /ask claude/i }));

    expect(
      await screen.findByText("It was a week shaped by the reading habit."),
    ).toBeInTheDocument();
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["reflection"] }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/claude/weekly-essay",
      expect.objectContaining({ method: "POST" }),
    );
    // Body carries the weekKey.
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ weekKey: "2026-04-13" });
  });

  it("surfaces the error event message", async () => {
    const events = ['event: error\ndata: {"message":"rate limited"}\n\n'];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(sseResponse(events)));

    const user = userEvent.setup();
    render(
      <WeeklyEssaySection weekKey="2026-04-13" weekLabel="Week of April 13" existing={null} />,
      { wrapper: wrap(buildClient()) },
    );
    await user.click(screen.getByRole("button", { name: /ask claude/i }));
    expect(await screen.findByText("rate limited")).toBeInTheDocument();
  });
});
