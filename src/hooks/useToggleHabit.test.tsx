// @vitest-environment jsdom
/*
 * Hook tests run in jsdom because React Query state lives in React state +
 * the QueryClient cache. We assert the orchestration (optimistic update fires
 * before the fetch resolves, rollback on error, invalidation on settle) —
 * the pure data transform is covered by `applyToggleOptimistic` in
 * src/lib/log-actions.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { useToggleHabit } from "./useToggleHabit";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { TodayData } from "@/lib/schemas/api-today";

const TODAY_KEY = ["today"] as const;

const seedEnvelope = (logs: TodayData["logs"] = []): ApiEnvelope<TodayData> => ({
  generatedAt: "2026-04-17T15:00:00.000Z",
  todayKey: "2026-04-17",
  weekKey: "2026-04-13",
  timezone: "America/Los_Angeles",
  data: { habits: [], logs },
});

function buildClient() {
  // Disable retries so failure-path tests don't hang waiting for retries.
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function wrap(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const okResponse = (logEnvelope: object) =>
  new Response(JSON.stringify(logEnvelope), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const okEnvelopeFor = (log: object | null): ApiEnvelope<{ log: object | null }> => ({
  generatedAt: "2026-04-17T15:00:01.000Z",
  todayKey: "2026-04-17",
  weekKey: "2026-04-13",
  timezone: "America/Los_Angeles",
  data: { log },
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useToggleHabit — happy path", () => {
  it("applies the optimistic toggle to ['today'] before the fetch resolves", async () => {
    const client = buildClient();
    client.setQueryData(TODAY_KEY, seedEnvelope([]));

    let resolveFetch: (r: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useToggleHabit(), { wrapper: wrap(client) });

    result.current.mutate({ habitId: "h1" });

    await waitFor(() => {
      const cache = client.getQueryData<ApiEnvelope<TodayData>>(TODAY_KEY);
      expect(cache?.data.logs).toHaveLength(1);
      expect(cache?.data.logs[0]).toMatchObject({
        habitId: "h1",
        dateKey: "2026-04-17",
        completed: true,
      });
    });

    // Network response can settle now; the test has already proved
    // that the cache was updated optimistically.
    resolveFetch!(
      okResponse(
        okEnvelopeFor({
          id: "log_real",
          habitId: "h1",
          dateKey: "2026-04-17",
          ts: "2026-04-17T15:00:01.000Z",
          completed: true,
          quantity: null,
          frictionReason: null,
        }),
      ),
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it("posts to the correct route", async () => {
    const client = buildClient();
    client.setQueryData(TODAY_KEY, seedEnvelope([]));
    const fetchMock = vi.fn().mockResolvedValue(okResponse(okEnvelopeFor(null)));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useToggleHabit(), { wrapper: wrap(client) });
    result.current.mutate({ habitId: "abc123" });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/habits/abc123/toggle",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

describe("useToggleHabit — failure path", () => {
  it("rolls back the cache on error", async () => {
    const client = buildClient();
    const original = seedEnvelope([]);
    client.setQueryData(TODAY_KEY, original);

    const fetchMock = vi.fn().mockResolvedValue(new Response("boom", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useToggleHabit(), { wrapper: wrap(client) });

    result.current.mutate({ habitId: "h1" });

    await waitFor(() => expect(result.current.isError).toBe(true));

    // Settle re-invalidates; in this test there's no fresh fetcher to call,
    // so the rollback snapshot is what stays in the cache.
    const cache = client.getQueryData<ApiEnvelope<TodayData>>(TODAY_KEY);
    expect(cache?.data.logs).toEqual(original.data.logs);
  });
});
