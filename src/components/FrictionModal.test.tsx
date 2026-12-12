// @vitest-environment jsdom
/*
 * FrictionModal owns the skip mutation — the test asserts (a) the four
 * reason buttons render with the right labels, (b) clicking one POSTs to
 * the skip endpoint with the reason id, and (c) the modal closes
 * immediately on click (the optimistic cache update + rollback handle
 * any mutation failure visually).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { FrictionModal } from "./FrictionModal";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { HabitDto, TodayData } from "@/lib/schemas/api-today";

const TODAY_KEY = ["today"] as const;

const baseHabit: HabitDto = {
  id: "h1",
  name: "Morning walk",
  type: "boolean",
  unit: null,
  target: null,
  frequency: { type: "daily" },
  scheduledTime: "07:00",
  scheduledTimeByDay: null,
  durationMinutes: 30,
  pausedAt: null,
  identities: [{ id: "id_1", name: "The person who moves", isPrimary: true }],
  why: "",
  howToStart: "",
  keepGoing: "",
  sessionPlan: null,
};

const seedEnvelope = (): ApiEnvelope<TodayData> => ({
  generatedAt: "2026-04-17T15:00:00.000Z",
  todayKey: "2026-04-17",
  weekKey: "2026-04-13",
  timezone: "America/Los_Angeles",
  data: { habits: [baseHabit], logs: [] },
});

const okResponse = (envelope: object) =>
  new Response(JSON.stringify(envelope), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const okEnvelope = (log: object | null): ApiEnvelope<{ log: object | null }> => ({
  generatedAt: "2026-04-17T15:00:01.000Z",
  todayKey: "2026-04-17",
  weekKey: "2026-04-13",
  timezone: "America/Los_Angeles",
  data: { log },
});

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

function renderModal(
  args: {
    habit?: HabitDto;
    onClose?: () => void;
  } = {},
) {
  const client = buildClient();
  client.setQueryData(TODAY_KEY, seedEnvelope());
  return {
    client,
    onClose: args.onClose,
    ...render(
      <FrictionModal habit={args.habit ?? baseHabit} onClose={args.onClose ?? (() => {})} />,
      { wrapper: wrap(client) },
    ),
  };
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FrictionModal — render", () => {
  it("shows the habit name in the heading", () => {
    renderModal();
    expect(screen.getByRole("heading", { name: "Morning walk" })).toBeInTheDocument();
  });

  it("renders one button per FRICTION_OPTIONS entry with the human label", () => {
    renderModal();
    expect(screen.getByRole("button", { name: "Forgot" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No time" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No energy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Didn't want to" })).toBeInTheDocument();
  });

  it("uses aria-modal on the dialog and labels it via the heading", () => {
    renderModal();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const heading = screen.getByRole("heading", { name: "Morning walk" });
    expect(dialog.getAttribute("aria-labelledby")).toBe(heading.id);
  });
});

describe("FrictionModal — submission", () => {
  it("clicking a reason POSTs to /api/habits/:id/skip with the reason id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      okResponse(
        okEnvelope({
          id: "log_1",
          habitId: "h1",
          dateKey: "2026-04-17",
          ts: "2026-04-17T15:00:01.000Z",
          completed: false,
          quantity: null,
          frictionReason: "no_time",
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderModal();
    await userEvent.click(screen.getByRole("button", { name: "No time" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/habits/h1/skip",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ reason: "no_time" }),
      }),
    );
  });

  it("calls onClose immediately after the click (does not wait for fetch)", async () => {
    const onClose = vi.fn();
    let resolveFetch: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );

    renderModal({ onClose });
    await userEvent.click(screen.getByRole("button", { name: "Forgot" }));

    expect(onClose).toHaveBeenCalledTimes(1);

    // Clean up the in-flight fetch so the test doesn't leak handles.
    resolveFetch!(okResponse(okEnvelope(null)));
  });

  it("optimistically writes the skipped log into the cache before the fetch resolves", async () => {
    let resolveFetch: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );

    const { client } = renderModal();
    await userEvent.click(screen.getByRole("button", { name: "No energy" }));

    await waitFor(() => {
      const cache = client.getQueryData<ApiEnvelope<TodayData>>(TODAY_KEY);
      expect(cache?.data.logs).toHaveLength(1);
      expect(cache?.data.logs[0]).toMatchObject({
        habitId: "h1",
        completed: false,
        frictionReason: "low_energy",
      });
    });

    resolveFetch!(okResponse(okEnvelope(null)));
  });
});
